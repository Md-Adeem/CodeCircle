import { testDatabase } from './test-db.js';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
import { Question, Quiz } from '../src/modules/quizzes/content.models.js';
import { Attempt } from '../src/modules/attempts/attempt.model.js';
import { sweepExpired } from '../src/modules/attempts/attempt.service.js';
import { hashPassword } from '../src/modules/auth/crypto.js';
import { istDay } from '../src/modules/quizzes/content.validation.js';
const uri = testDatabase(),
  suite = uri ? describe : describe.skip;
suite('Mongo-backed Arena lifecycle', () => {
  const name = 'codecircle_arena_test_' + randomUUID().replace(/-/g, '');
  const app = createApp(readConfig({ NODE_ENV: 'test' }), () =>
    mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  );
  const a = request.agent(app),
    b = request.agent(app),
    admin = request.agent(app),
    password = 'VeryLongPassword123!',
    origin = 'http://localhost:5173';
  const write = (agent: typeof a, method: 'post' | 'put', path: string, body: object) =>
    agent[method]('/api/v1' + path)
      .set('Origin', origin)
      .set('X-CodeCircle-Request', '1')
      .send(body);
  let quizId: string, questionId: mongoose.Types.ObjectId;
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: name, serverSelectionTimeoutMS: 10000 });
    await Promise.all([User.init(), Session.init(), Question.init(), Quiz.init(), Attempt.init()]);
    const passwordHash = await hashPassword(password);
    for (const [agent, username, role] of [
      [a, 'Alpha', 'student'],
      [b, 'Beta', 'student'],
      [admin, 'Founder', 'admin'],
    ] as const) {
      const email = username.toLowerCase() + '@example.com';
      await User.create({
        email,
        username,
        usernameKey: username.toLowerCase(),
        passwordHash,
        role,
        verifiedAt: new Date(),
      });
      expect((await write(agent, 'post', '/auth/login', { email, password })).status).toBe(200);
    }
    const data = {
      prompt: 'Which search halves a sorted interval?',
      topic: 'DSA',
      difficulty: 'easy' as const,
      options: ['Linear', 'Binary', 'BFS', 'DFS'],
      correctIndex: 1,
      explanation: 'Binary search halves the interval.',
    };
    const question = await Question.create(data);
    questionId = question._id;
    const now = Date.now();
    const quiz = await Quiz.create({
      title: 'Arena integration fixture',
      questionIds: [questionId],
      opensAt: new Date(now - 10000),
      closesAt: new Date(now + 300000),
      durationMinutes: 2,
      status: 'published',
      publishedDay: istDay(new Date(now)),
      revision: 1,
      snapshot: [{ ...data, questionId, questionRevision: 0 }],
    });
    quizId = String(quiz._id);
  }, 30000);
  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === name)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }, 20000);
  it('persists one attempt, hides keys, resolves races, expires saved answers, releases immutable review and protects ownership', async () => {
    expect((await write(admin, 'post', `/quizzes/${quizId}/attempts`, {})).status).toBe(403);
    const initial = await a.get(`/api/v1/quizzes/${quizId}/attempt`);
    expect(initial.body.attempt).toBeNull();
    expect(initial.body.quiz).not.toHaveProperty('snapshot');
    const starts = await Promise.all([
      write(a, 'post', `/quizzes/${quizId}/attempts`, {}),
      write(a, 'post', `/quizzes/${quizId}/attempts`, {}),
    ]);
    expect(starts.map((r) => r.status).sort()).toEqual([200, 201]);
    const attempt = starts[0].body.attempt,
      id = attempt.id;
    expect(starts[1].body.attempt.id).toBe(id);
    expect(starts[1].body.attempt.deadlineAt).toBe(attempt.deadlineAt);
    expect(await Attempt.countDocuments({ quizId })).toBe(1);
    expect(attempt.answers).toEqual([null]);
    expect(attempt.questions[0]).not.toHaveProperty('correctIndex');
    expect(attempt.questions[0]).not.toHaveProperty('explanation');
    expect(attempt.result).toBeNull();
    expect((await b.get(`/api/v1/attempts/${id}`)).status).toBe(404);
    expect(
      (await write(b, 'put', `/attempts/${id}/answers`, { revision: 0, questionIndex: 0, optionIndex: 1 }))
        .status,
    ).toBe(404);
    expect(
      (await write(a, 'put', `/attempts/${id}/answers`, { revision: 0, questionIndex: 0, optionIndex: 4 }))
        .status,
    ).toBe(400);
    expect(
      (await write(a, 'put', `/attempts/${id}/answers`, { revision: 0, questionIndex: 2, optionIndex: 1 }))
        .status,
    ).toBe(400);
    const target = '/attempts/' + id + '/answers';
    for (const compact of [true, false]) {
      const valid = { compact, revision: 0, questionIndex: 0, optionIndex: 1 };
      for (const field of ['revision', 'questionIndex', 'optionIndex']) {
        const result = await write(a, 'put', target, { ...valid, [field]: { invalid: true } });
        expect(result.status).toBe(400);
      }
    }
    const unchanged = await Attempt.findById(id).lean();
    expect(unchanged?.revision).toBe(0);
    expect(unchanged?.answers).toEqual([null]);
    const compact = { compact: true, revision: 0, questionIndex: 0, optionIndex: 1 };
    expect((await write(b, 'put', target, compact)).status).toBe(404);
    expect((await write(a, 'put', target, { ...compact, questionIndex: 1 })).status).toBe(400);
    const ack = await write(a, 'put', target, compact);
    expect(ack.status).toBe(200);
    expect(ack.body.ack.revision).toBe(1);
    expect(ack.body.ack.answers).toEqual([1]);
    expect(ack.body.ack).not.toHaveProperty('questions');
    expect((await write(a, 'put', target, { ...compact, optionIndex: 0 })).status).toBe(409);
    const resumed = (await a.get(`/api/v1/quizzes/${quizId}/attempt`)).body.attempt;
    expect(resumed.answers).toEqual([1]);
    expect(resumed.deadlineAt).toBe(attempt.deadlineAt);
    expect(resumed.revision).toBe(1);
    // Bank edit cannot change the published answer key.
    await Question.updateOne({ _id: questionId }, { $set: { correctIndex: 0 } });
    const submissions = await Promise.all([
      write(a, 'post', `/attempts/${id}/submit`, { revision: 1 }),
      write(a, 'post', `/attempts/${id}/submit`, { revision: 1 }),
    ]);
    for (const response of submissions) {
      expect(response.status).toBe(200);
      expect(response.body.attempt.status).toBe('submitted');
      expect(response.body.attempt.result).toBeNull();
      expect(response.body.attempt.questions).toEqual([]);
    }
    expect(submissions[0].body.attempt.finalizedAt).toBe(submissions[1].body.attempt.finalizedAt);
    expect((await a.get(`/api/v1/attempts/${id}/result`)).status).toBe(409);
    expect(
      (await write(a, 'put', `/attempts/${id}/answers`, { revision: 2, questionIndex: 0, optionIndex: 0 }))
        .status,
    ).toBe(409);
    const second = (await write(b, 'post', `/quizzes/${quizId}/attempts`, {})).body.attempt;
    expect(
      (
        await write(b, 'put', `/attempts/${second.id}/answers`, {
          revision: 0,
          questionIndex: 0,
          optionIndex: 1,
        })
      ).status,
    ).toBe(200);
    // Test-only clock fixture. Direct collection edit bypasses immutable schema; no production endpoint permits it.
    await Attempt.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(second.id) },
      { $set: { deadlineAt: new Date(Date.now() - 10) } },
    );
    expect(
      (
        await write(b, 'put', '/attempts/' + second.id + '/answers', {
          ...compact,
          revision: 1,
          optionIndex: 3,
        })
      ).status,
    ).toBe(409);
    await sweepExpired();
    const expired = await Attempt.findById(second.id).lean();
    expect(expired?.status).toBe('expired');
    expect(expired?.score).toBe(1);
    expect(
      (
        await write(b, 'put', `/attempts/${second.id}/answers`, {
          revision: 1,
          questionIndex: 0,
          optionIndex: 0,
        })
      ).status,
    ).toBe(409);
    await sweepExpired();
    expect((await Attempt.findById(second.id).lean())?.revision).toBe(expired?.revision);
    await Quiz.collection.updateOne(
      { _id: new mongoose.Types.ObjectId(quizId) },
      { $set: { closesAt: new Date(Date.now() - 1) } },
    );
    const result = await a.get(`/api/v1/attempts/${id}/result`);
    expect(result.status).toBe(200);
    expect(result.body.attempt.result.correct).toBe(1);
    expect(result.body.attempt.questions[0].correctIndex).toBe(1);
    expect(result.body.attempt.questions[0].explanation).toBe('Binary search halves the interval.');
    const history = await a.get('/api/v1/attempts');
    expect(history.body.total).toBe(1);
    expect(history.body.items[0].id).toBe(id);
    expect(history.body.items[0].result.correct).toBe(1);
    expect(history.body.items[0]).not.toHaveProperty('questions');
  }, 30000);
});
