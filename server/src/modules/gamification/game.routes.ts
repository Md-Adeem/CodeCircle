import { workers } from '../health/workers.js';
import { MailDay, utcDay, DAILY_LIMIT, VERIFY_LIMIT } from '../auth/resend.js';
import { Router } from 'express';
import { z } from 'zod';
import { User, accountView } from '../users/user.model.js';
import { Quiz } from '../quizzes/content.models.js';
import { Attempt } from '../attempts/attempt.model.js';
import { istDay } from '../quizzes/content.validation.js';
import { Reward, Entitlement } from '../rewards/reward.models.js';
import { CoinTransaction, DailyStanding } from './game.models.js';
import { rankRows, shiftDay, validDay, weekStart } from './game.rules.js';
const pageSchema = z.coerce.number().int().min(1).max(10000).default(1);
const daySchema = z
  .string()
  .refine(validDay, 'Use a valid YYYY-MM-DD date')
  .refine((d) => d >= '2000-01-01' && d <= '2099-12-31', 'Date out of range');
const listSchema = z.object({ day: daySchema.optional(), page: pageSchema }).strict();
const pageOnly = z.object({ page: pageSchema }).strict();
const SIZE = 20;
function bad(res: import('express').Response) {
  res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Invalid date or page' } });
}
export function gameMeRoutes() {
  const r = Router();
  r.get('/dashboard', async (_req, res) => {
    const user = await User.findById(res.locals.actorId).lean();
    if (!user) {
      res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in again' } });
      return;
    }
    const recent = await DailyStanding.find({ userId: user._id }).sort({ day: -1 }).limit(5).lean();
    const owned =
      user.role === 'student' ? await Entitlement.find({ userId: user._id }).select('rewardId').lean() : [];
    const next =
      user.role === 'student'
        ? await Reward.findOne({
            status: 'published',
            stock: { $gt: 0 },
            _id: { $nin: owned.map((x) => x.rewardId) },
          })
            .sort({ coinCost: 1, _id: 1 })
            .select('title coinCost')
            .lean()
        : null;
    res.json({
      user: accountView(user),
      arenaAvailable: true,
      libraryCount: owned.length,
      nextReward: next ? { title: next.title, coinCost: next.coinCost } : null,
      recent: recent.map((s) => ({
        day: s.day,
        quizId: String(s.quizId),
        rank: s.rank,
        score: s.score,
        total: s.total,
        xp: s.xp,
        coins: s.completionCoins + s.placementCoins + s.bonusCoins,
      })),
      lastQuizDay: user.lastQuizDay ?? null,
    });
  });
  r.get('/coins', async (req, res) => {
    const p = pageOnly.safeParse(req.query);
    if (!p.success) {
      bad(res);
      return;
    }
    const filter = { userId: res.locals.actorId };
    const [user, items, total] = await Promise.all([
      User.findById(res.locals.actorId).lean(),
      CoinTransaction.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((p.data.page - 1) * SIZE)
        .limit(SIZE)
        .lean(),
      CoinTransaction.countDocuments(filter),
    ]);
    if (!user) {
      res.status(401).json({ error: { code: 'AUTH_REQUIRED', message: 'Sign in again' } });
      return;
    }
    res.json({
      balance: user.coins ?? 0,
      items: items.map((x) => ({
        id: String(x._id),
        day: x.day,
        amount: x.amount,
        reason: x.reason,
        note: x.note,
        createdAt: x.createdAt,
      })),
      total,
      page: p.data.page,
      pageSize: SIZE,
    });
  });
  return r;
}
export function leaderboardRoutes() {
  const r = Router();
  r.get('/daily', async (req, res) => {
    const p = listSchema.safeParse(req.query);
    if (!p.success) {
      bad(res);
      return;
    }
    const day = p.data.day ?? istDay(new Date()),
      page = p.data.page;
    const quiz = await Quiz.findOne({ status: 'published', publishedDay: { $eq: day } })
      .select('title closesAt opensAt gameSettledAt')
      .lean();
    const state = !quiz
      ? 'no_quiz'
      : new Date() < quiz.opensAt
        ? 'scheduled'
        : new Date() < quiz.closesAt
          ? 'open'
          : quiz.gameSettledAt
            ? 'settled'
            : 'pending';
    const rows =
      state === 'settled' ? await DailyStanding.find({ day: { $eq: day } }).sort({ rank: 1, username: 1 }).lean() : [];
    // Explicit allowlist: never expose user IDs, emails, attempts, flags, or private balances.
    const publicRows = rows.map((s) => ({
      rank: s.rank,
      username: s.username,
      score: s.score,
      total: s.total,
      elapsedMs: s.elapsedMs,
    }));
    const own = rows.find((x) => String(x.userId) === String(res.locals.actorId));
    res.json({
      day,
      state,
      title: quiz?.title ?? null,
      items: publicRows.slice((page - 1) * SIZE, page * SIZE),
      total: rows.length,
      page,
      pageSize: SIZE,
      myRank: own?.rank ?? null,
    });
  });
  r.get('/weekly', async (req, res) => {
    const p = listSchema.safeParse(req.query);
    if (!p.success) {
      bad(res);
      return;
    }
    const week = weekStart(p.data.day ?? istDay(new Date())),
      end = shiftDay(week, 6),
      page = p.data.page;
    const records = await DailyStanding.find({ week: { $eq: week } }).sort({ day: 1 }).lean();
    const totals = new Map<
      string,
      { id: string; username: string; score: number; total: number; elapsedMs: number; quizzes: number }
    >();
    for (const row of records) {
      const id = String(row.userId);
      const old = totals.get(id) ?? {
        id,
        username: row.username,
        score: 0,
        total: 0,
        elapsedMs: 0,
        quizzes: 0,
      };
      old.username = row.username;
      old.score += row.score;
      old.total += row.total;
      old.elapsedMs += row.elapsedMs;
      old.quizzes++;
      totals.set(id, old);
    }
    const ranked = rankRows([...totals.values()]).sort(
      (a, b) => a.rank - b.rank || a.username.localeCompare(b.username),
    );
    const [settled, pending] = await Promise.all([
      Quiz.countDocuments({
        status: 'published',
        publishedDay: { $gte: week, $lte: end },
        gameSettledAt: { $ne: null },
      }),
      Quiz.countDocuments({
        status: 'published',
        publishedDay: { $gte: week, $lte: end },
        closesAt: { $lte: new Date() },
        gameSettledAt: null,
      }),
    ]);
    const own = ranked.find((x) => x.id === String(res.locals.actorId));
    res.json({
      week,
      end,
      settled,
      pending,
      items: ranked
        .slice((page - 1) * SIZE, page * SIZE)
        .map(({ rank, username, score, total, elapsedMs, quizzes }) => ({
          rank,
          username,
          score,
          total,
          elapsedMs,
          quizzes,
        })),
      total: ranked.length,
      page,
      pageSize: SIZE,
      myRank: own?.rank ?? null,
    });
  });
  return r;
}
export function adminGameRoutes() {
  const r = Router();
  r.get('/operations', async (_req, res) => {
    const now = new Date(),
      day = utcDay(now);
    const [expired, unsettled, mail] = await Promise.all([
      Attempt.countDocuments({ status: 'active', deadlineAt: { $lte: now } }),
      Quiz.countDocuments({ status: 'published', gameSettledAt: null, closesAt: { $lte: now } }),
      MailDay.findById(day).lean(),
    ]);
    res.json({
      healthy: workers.healthy(),
      workers: workers.snapshot(),
      expired,
      unsettled,
      mail: { day, used: mail?.total ?? 0, limit: DAILY_LIMIT, verificationCutoff: VERIFY_LIMIT },
    });
  });

  r.get('/game/status', async (_req, res) => {
    const [pending, latest] = await Promise.all([
      Quiz.countDocuments({ status: 'published', closesAt: { $lte: new Date() }, gameSettledAt: null }),
      Quiz.findOne({ gameSettledAt: { $ne: null } })
        .sort({ gameSettledAt: -1 })
        .select('title publishedDay gameSettledAt')
        .lean(),
    ]);
    res.json({
      pending,
      latest: latest
        ? { title: latest.title, day: latest.publishedDay, settledAt: latest.gameSettledAt }
        : null,
    });
  });
  r.get('/game/flags', async (req, res) => {
    const p = pageOnly.safeParse(req.query);
    if (!p.success) {
      bad(res);
      return;
    }
    const closed = await Quiz.find({ status: 'published', closesAt: { $lte: new Date() } })
      .select('_id')
      .lean();
    const filter = { quizId: { $in: closed.map((q) => q._id) }, 'flags.0': { $exists: true } };
    const [rows, total] = await Promise.all([
      Attempt.find(filter)
        .sort({ finalizedAt: -1, _id: -1 })
        .skip((p.data.page - 1) * SIZE)
        .limit(SIZE)
        .lean(),
      Attempt.countDocuments(filter),
    ]);
    const users = await User.find({ _id: { $in: rows.map((x) => x.userId) } })
      .select('username')
      .lean();
    const names = new Map(users.map((u) => [String(u._id), u.username]));
    res.json({
      items: rows.map((x) => ({
        attemptId: String(x._id),
        quizId: String(x.quizId),
        username: names.get(String(x.userId)) ?? 'Deleted account',
        flags: x.flags,
        elapsedMs: x.elapsedMs,
        eligible: x.eligible,
      })),
      total,
      page: p.data.page,
      pageSize: SIZE,
    });
  });
  return r;
}
