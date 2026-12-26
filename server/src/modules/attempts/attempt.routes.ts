import mongoose from 'mongoose';
import { Router, type Response, type RequestHandler } from 'express';
import { z } from 'zod';
import { Attempt } from './attempt.model.js';
import { Quiz } from '../quizzes/content.models.js';
import { objectId } from '../quizzes/content.validation.js';
import { attemptDeadline } from './attempt.rules.js';
import { attemptView, beforeDeadline, expireIfDue, finalize, loadQuiz } from './attempt.service.js';
const empty = z.object({}).strict();
const answerSlots = Array.from({ length: 30 }, (_, i) => 'answers.' + i);
const answerInput = z
  .object({
    compact: z.boolean().optional(),
    revision: z.number().int().min(0),
    questionIndex: z.number().int().min(0).max(answerSlots.length - 1),
    optionIndex: z.number().int().min(0).max(3).nullable(),
  })
  .strict();
const submitInput = z.object({ revision: z.number().int().min(0) }).strict();
const pageInput = z.object({ page: z.coerce.number().int().min(1).max(10000).default(1) }).strict();
function fail(res: Response, status: number, code: string, message: string) {
  res.status(status).json({ error: { code, message } });
}
function parse<S extends z.ZodTypeAny>(schema: S, value: unknown, res: Response): z.output<S> | undefined {
  const p = schema.safeParse(value);
  if (!p.success) {
    fail(res, 400, 'INVALID_INPUT', p.error.issues[0].message);
    return;
  }
  return p.data;
}
const student: RequestHandler = (_req, res, next) => {
  if (res.locals.account.role !== 'student') {
    fail(res, 403, 'STUDENT_ONLY', 'Use a student account for competitive quizzes.');
    return;
  }
  next();
};
export function arenaQuizRoutes() {
  const r = Router();
  r.get('/:id/attempt', student, async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id) return;
    const q = await loadQuiz(id);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    const a = await Attempt.findOne({ quizId: id, userId: res.locals.actorId }).lean();
    const now = new Date();
    res.json({
      quiz: {
        id,
        title: q.title,
        opensAt: q.opensAt,
        closesAt: q.closesAt,
        durationMinutes: q.durationMinutes,
        questionCount: q.snapshot.length,
        status: now < q.opensAt ? 'scheduled' : now >= q.closesAt ? 'closed' : 'open',
      },
      serverTime: now,
      attempt: a ? attemptView(await expireIfDue(a, q), q) : null,
    });
  });
  r.post('/:id/attempts', student, async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id || !parse(empty, req.body, res)) return;
    const q = await loadQuiz(id);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    const owner = { quizId: id, userId: res.locals.actorId };
    const existing = await Attempt.findOne(owner).lean();
    if (existing) {
      res.json({ attempt: attemptView(await expireIfDue(existing, q), q) });
      return;
    }
    const now = new Date();
    if (now < q.opensAt || now >= q.closesAt) {
      fail(res, 409, 'QUIZ_NOT_OPEN', 'Quiz is outside its participation window.');
      return;
    }
    if (!q.snapshot.length || q.snapshot.length !== q.questionIds.length) {
      fail(res, 409, 'QUIZ_UNAVAILABLE', 'Quiz content is unavailable.');
      return;
    }
    // Fence creation against settlement: both transactions write the quiz document.
    const session = await mongoose.startSession();
    try {
      const outcome = await session.withTransaction(
        async () => {
          const prior = await Attempt.findOne(owner).session(session).lean();
          if (prior) return { attempt: prior, created: false };
          const startedAt = new Date();
          const gate = await Quiz.updateOne(
            {
              _id: q._id,
              status: 'published',
              revision: q.revision,
              gameSettledAt: null,
              $expr: { $and: [{ $lte: ['$opensAt', '$$NOW'] }, { $gt: ['$closesAt', '$$NOW'] }] },
            },
            { $inc: { attemptStartCount: 1 } },
            { session },
          );
          if (!gate.modifiedCount) return null;
          const [a] = await Attempt.create(
            [
              {
                ...owner,
                quizRevision: q.revision,
                startedAt,
                deadlineAt: attemptDeadline(startedAt, q.closesAt, q.durationMinutes),
                answers: Array(q.snapshot.length).fill(null),
              },
            ],
            { session },
          );
          return { attempt: a.toObject(), created: true };
        },
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' } },
      );
      if (!outcome) {
        fail(res, 409, 'QUIZ_NOT_OPEN', 'Quiz is outside its participation window.');
        return;
      }
      res
        .status(outcome.created ? 201 : 200)
        .json({ attempt: attemptView(await expireIfDue(outcome.attempt, q), q) });
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
      const a = await Attempt.findOne(owner).lean();
      if (!a) throw e;
      res.json({ attempt: attemptView(await expireIfDue(a, q), q) });
    } finally {
      await session.endSession();
    }
  });
  return r;
}
export function attemptRoutes() {
  const r = Router();
  r.use(student);
  r.get('/', async (req, res) => {
    const p = parse(pageInput, req.query, res);
    if (!p) return;
    const owner = { userId: res.locals.actorId };
    const [rows, total] = await Promise.all([
      Attempt.find(owner)
        .sort({ startedAt: -1, _id: -1 })
        .skip((p.page - 1) * 20)
        .limit(20)
        .lean(),
      Attempt.countDocuments(owner),
    ]);
    const quizzes = await Quiz.find({ _id: { $in: rows.map((a) => a.quizId) }, status: 'published' })
      .select('+snapshot')
      .lean();
    const map = new Map(quizzes.map((q) => [String(q._id), q]));
    const items = await Promise.all(
      rows.map(async (a) => {
        const q = map.get(String(a.quizId));
        if (!q) return null;
        const current = await expireIfDue(a, q);
        const v = attemptView(current, q);
        return {
          id: v.id,
          quizId: v.quizId,
          title: v.title,
          status: v.status,
          startedAt: v.startedAt,
          closesAt: v.closesAt,
          reviewAvailable: v.reviewAvailable,
          result: v.result,
        };
      }),
    );
    res.json({ items: items.filter(Boolean), total, page: p.page, pageSize: 20 });
  });
  r.get('/:id', async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id) return;
    const a = await Attempt.findOne({ _id: id, userId: res.locals.actorId }).lean();
    if (!a) {
      fail(res, 404, 'NOT_FOUND', 'Attempt not found');
      return;
    }
    const q = await loadQuiz(a.quizId);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    res.json({ attempt: attemptView(await expireIfDue(a, q), q) });
  });
  r.get('/:id/result', async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id) return;
    const a = await Attempt.findOne({ _id: id, userId: res.locals.actorId }).lean();
    if (!a) {
      fail(res, 404, 'NOT_FOUND', 'Attempt not found');
      return;
    }
    const q = await loadQuiz(a.quizId);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    const v = attemptView(await expireIfDue(a, q), q);
    if (!v.reviewAvailable) {
      fail(res, 409, 'RESULT_NOT_RELEASED', 'Results are available after the quiz closes.');
      return;
    }
    res.json({ attempt: v });
  });
  r.put('/:id/answers', async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id) return;
    const p = parse(answerInput, req.body, res);
    if (!p) return;
    const owner = { _id: new mongoose.Types.ObjectId(id), userId: res.locals.actorId };
    // Construct both MongoDB filters from validated scalars and fixed server keys.
    const revision = { $eq: Number(p.revision) };
    const slot = answerSlots[p.questionIndex];
    if (!slot) {
      fail(res, 400, 'INVALID_INPUT', 'Question index is outside the quiz.');
      return;
    }
    // Browser already has the immutable snapshot. A compact acknowledgement
    // needs only one atomic DB operation after fresh session/owner checks.
    // No answer key, user input for timestamps, or client-provided quiz IDs.
    if (p.compact) {
      const updated = await Attempt.findOneAndUpdate(
        {
          ...owner,
          status: 'active',
          revision,
          [slot]: { $exists: true },
          ...beforeDeadline,
        },
        { $set: { [slot]: p.optionIndex }, $inc: { revision: 1 } },
        { returnDocument: 'after' },
      )
        .select('answers revision deadlineAt')
        .lean();
      if (updated) {
        res.json({
          ack: {
            id: String(updated._id),
            answers: updated.answers,
            revision: updated.revision,
            deadlineAt: updated.deadlineAt,
            serverTime: new Date(),
          },
        });
        return;
      }
      // Diagnostic reads only on a failed compare and set. Never retry a stale write.
      const prior = await Attempt.findOne(owner).select('status deadlineAt answers').lean();
      if (!prior) {
        fail(res, 404, 'NOT_FOUND', 'Attempt not found');
        return;
      }
      if (prior.status !== 'active' || prior.deadlineAt <= new Date()) {
        fail(res, 409, 'ATTEMPT_ENDED', 'Time has ended. Reload the saved attempt.');
        return;
      }
      if (p.questionIndex >= prior.answers.length) {
        fail(res, 400, 'INVALID_INPUT', 'Question index is outside the quiz.');
        return;
      }
      fail(res, 409, 'ATTEMPT_CONFLICT', 'The saved attempt changed.');
      return;
    }
    const a = await Attempt.findOne(owner).lean();
    if (!a) {
      fail(res, 404, 'NOT_FOUND', 'Attempt not found');
      return;
    }
    const q = await loadQuiz(a.quizId);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    const current = await expireIfDue(a, q);
    if (current.status !== 'active' || current.deadlineAt <= new Date()) {
      fail(res, 409, 'ATTEMPT_ENDED', 'Your attempt has ended. Reload to view its status.');
      return;
    }
    if (p.questionIndex >= q.snapshot.length || p.questionIndex >= current.answers.length) {
      fail(res, 400, 'INVALID_INPUT', 'Question index is outside the quiz.');
      return;
    }
    const updated = await Attempt.findOneAndUpdate(
      { ...owner, status: 'active', revision, ...beforeDeadline },
      { $set: { [slot]: p.optionIndex }, $inc: { revision: 1 } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) {
      fail(res, 409, 'ATTEMPT_CONFLICT', 'Attempt changed or ended. Reload before saving.');
      return;
    }
    res.json({ attempt: attemptView(updated, q) });
  });
  r.post('/:id/submit', async (req, res) => {
    const id = parse(objectId, req.params.id, res);
    if (!id) return;
    const p = parse(submitInput, req.body, res);
    if (!p) return;
    const a = await Attempt.findOne({ _id: id, userId: res.locals.actorId }).lean();
    if (!a) {
      fail(res, 404, 'NOT_FOUND', 'Attempt not found');
      return;
    }
    const q = await loadQuiz(a.quizId);
    if (!q) {
      fail(res, 404, 'NOT_FOUND', 'Quiz not found');
      return;
    }
    const current = await expireIfDue(a, q);
    if (current.status !== 'active') {
      res.json({ attempt: attemptView(current, q) });
      return;
    }
    if (current.revision !== p.revision) {
      fail(res, 409, 'ATTEMPT_CONFLICT', 'Attempt changed. Reload before submitting.');
      return;
    }
    const done = await finalize(current, q, 'submitted');
    if (done) {
      res.json({ attempt: attemptView(done, q) });
      return;
    }
    const fresh = await Attempt.findById(current._id).lean();
    if (fresh) {
      const latest = await expireIfDue(fresh, q);
      if (latest.status !== 'active') {
        res.json({ attempt: attemptView(latest, q) });
        return;
      }
    }
    fail(res, 409, 'ATTEMPT_CONFLICT', 'Attempt changed or ended. Reload before submitting.');
  });
  return r;
}
