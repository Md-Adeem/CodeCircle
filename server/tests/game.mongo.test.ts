import { testDatabase } from './test-db.js';
import { vi } from 'vitest';
import { workers } from '../src/modules/health/workers.js';
import { startExpiryWorker } from '../src/modules/attempts/attempt.service.js';
import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
import { Quiz, Question } from '../src/modules/quizzes/content.models.js';
import { Attempt } from '../src/modules/attempts/attempt.model.js';
import { rewardModels } from '../src/modules/rewards/reward.models.js';
import {
  CoinTransaction,
  DailyStanding,
  XpEvent,
  gameModels,
} from '../src/modules/gamification/game.models.js';
import { settleNextQuiz, startGameWorker } from '../src/modules/gamification/game.service.js';
import { DEFAULT_RULES, weekStart, shiftDay } from '../src/modules/gamification/game.rules.js';
import { digest, newToken } from '../src/modules/auth/crypto.js';
const uri = testDatabase(),
  suite = uri ? describe : describe.skip;
suite('Atomic MongoDB settlement (requires replica set)', () => {
  const name = 'codecircle_game_test_' + randomUUID().replace(/-/g, '');
  const app = createApp(readConfig({ NODE_ENV: 'test' }), () =>
    mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  );
  const users: mongoose.Types.ObjectId[] = [],
    tokens: string[] = [];
  const monday = shiftDay(weekStart(new Date().toISOString().slice(0, 10)), -7);
  const days = [monday, shiftDay(monday, 1), shiftDay(monday, 2)];
  const rules = { ...DEFAULT_RULES, weeklyCap: 50 };
  let pending: mongoose.Types.ObjectId;
  const get = (i: number, path: string) =>
    request(app)
      .get('/api/v1' + path)
      .set('Cookie', `cc_session=${tokens[i]}`);
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: name, serverSelectionTimeoutMS: 10000 });
    await Promise.all([
      User.init(),
      Session.init(),
      Quiz.init(),
      Question.init(),
      Attempt.init(),
      ...gameModels.map((m) => m.init()),
      ...rewardModels.map((m) => m.init()),
    ]);
    for (const [i, username] of ['Alpha', 'Beta', 'Gamma', 'Blank', 'Founder'].entries()) {
      const u = await User.create({
        email: `${username.toLowerCase()}@example.com`,
        username,
        usernameKey: username.toLowerCase(),
        passwordHash: 'test-fixture-not-a-password',
        role: i === 4 ? 'admin' : 'student',
        verifiedAt: new Date(),
      });
      users.push(u._id);
      const token = newToken();
      tokens.push(token);
      await Session.create({
        userId: u._id,
        tokenHash: digest(token),
        expiresAt: new Date(Date.now() + 3600000),
      });
    }
    const qId = new mongoose.Types.ObjectId();
    for (const [idx, day] of days.entries()) {
      const opensAt = new Date(day + 'T10:00:00Z'),
        closesAt = new Date(day + 'T11:00:00Z');
      const quiz = await Quiz.create({
        title: `Test competition ${day}`,
        questionIds: [qId],
        opensAt,
        closesAt,
        durationMinutes: 1,
        status: 'published',
        publishedDay: day,
        revision: 1,
        gameRules: rules,
      });
      for (let i = 0; i < 4; i++) {
        const blank = i === 3;
        const a = await new Attempt({
          userId: users[i],
          quizId: quiz._id,
          quizRevision: 1,
          startedAt: opensAt,
          deadlineAt: new Date(opensAt.getTime() + 60000),
          answers: [blank ? null : i === 2 ? 0 : 1],
          status: idx === 0 && i === 0 ? 'active' : 'submitted',
          score: blank || i === 2 ? 0 : 1,
          elapsedMs: i < 2 ? 1000 : 2000,
          answeredCount: blank ? 0 : 1,
          eligible: true,
          flags: i === 0 ? ['fast_completion'] : [],
          finalizedAt: new Date(opensAt.getTime() + 1000),
        }).save();
        if (idx === 0 && i === 0) pending = a._id;
      }
    }
  }, 30000);
  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === name)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }, 20000);
  it('waits for active attempts; concurrent workers pay once, cap bonuses, reconcile caches, expose only pseudonyms', async () => {
    expect(await settleNextQuiz(DEFAULT_RULES)).toBe(false);
    expect(await CoinTransaction.countDocuments()).toBe(0);
    await Attempt.updateOne({ _id: pending }, { $set: { status: 'submitted' } });
    await Promise.all([settleNextQuiz(DEFAULT_RULES), settleNextQuiz(DEFAULT_RULES)]);
    for (let i = 0; i < 4; i++) if (!(await settleNextQuiz(DEFAULT_RULES))) break;
    expect(await DailyStanding.countDocuments()).toBe(9);
    expect(await XpEvent.countDocuments()).toBe(9);
    expect(await settleNextQuiz(DEFAULT_RULES)).toBe(false);
    for (const i of [0, 1, 2, 3]) {
      const u = await User.findById(users[i]).lean(),
        ledger = await CoinTransaction.find({ userId: users[i] }).lean(),
        xp = await XpEvent.find({ userId: users[i] }).lean();
      expect(u?.coins).toBe(ledger.reduce((s, x) => s + x.amount, 0));
      expect(u?.xp).toBe(xp.reduce((s, x) => s + x.amount, 0));
      expect(u?.coins).toBeLessThanOrEqual(50);
    }
    expect((await User.findById(users[0]))?.coins).toBe(50);
    expect((await User.findById(users[0]))?.xp).toBe(90);
    expect((await User.findById(users[0]))?.streak).toBe(3);
    expect((await User.findById(users[3]))?.coins).toBe(0);
    const daily = await get(0, `/leaderboards/daily?day=${days[2]}`);
    expect(daily.status).toBe(200);
    expect(daily.body.items.map((x: { rank: number }) => x.rank)).toEqual([1, 1, 3]);
    expect(daily.body.myRank).toBe(1);
    expect(Object.keys(daily.body.items[0]).sort()).toEqual([
      'elapsedMs',
      'rank',
      'score',
      'total',
      'username',
    ]);
    const weekly = await get(0, `/leaderboards/weekly?day=${days[2]}`);
    expect(weekly.body.items.map((x: { rank: number }) => x.rank)).toEqual([1, 1, 3]);
    expect(weekly.body.items[0].score).toBe(3);
    expect(weekly.body.items[0].quizzes).toBe(3);
    const wallet = await get(0, '/me/coins');
    expect(wallet.body.balance).toBe(50);
    expect(wallet.body.items.reduce((s: number, x: { amount: number }) => s + x.amount, 0)).toBe(50);
    expect((await get(0, '/me/dashboard')).body.user.xp).toBe(90);
    expect((await get(0, '/admin/operations')).status).toBe(403);
    const ops = await get(4, '/admin/operations');
    expect(ops.status).toBe(200);
    expect(ops.body.unsettled).toBe(0);
    expect(ops.body.mail.limit).toBe(96);
    expect(ops.body.workers).toHaveProperty('expiry');
    expect((await get(0, '/admin/game/flags')).status).toBe(403);
    expect((await get(4, '/admin/game/flags')).body.total).toBe(3);
    expect((await get(4, '/admin/game/status')).body.pending).toBe(0);
  }, 60000);
  it('recovers an overdue quiz on worker startup and a second startup does not pay twice', async () => {
    const qId = new mongoose.Types.ObjectId(),
      now = Date.now();
    const q = await Quiz.create({
      title: 'Restart drill',
      status: 'published',
      publishedDay: shiftDay(monday, 3),
      opensAt: new Date(now - 121000),
      closesAt: new Date(now - 1000),
      durationMinutes: 1,
      revision: 1,
      questionIds: [qId],
      gameRules: DEFAULT_RULES,
      snapshot: [
        {
          questionId: qId,
          questionRevision: 0,
          prompt: 'Sum?',
          topic: 'Math',
          difficulty: 'easy',
          options: ['3', '4', '5', '6'],
          correctIndex: 1,
          explanation: 'Two plus two.',
        },
      ],
    });
    const a = await Attempt.create({
      userId: users[0],
      quizId: q._id,
      quizRevision: 1,
      startedAt: new Date(now - 110000),
      deadlineAt: new Date(now - 50000),
      answers: [1],
      status: 'active',
    });
    const stopExpiry = startExpiryWorker();
    try {
      await vi.waitFor(async () => expect((await Attempt.findById(a._id))?.status).toBe('expired'), {
        timeout: 5000,
      });
    } finally {
      stopExpiry();
    }
    for (let i = 0; i < 2; i++) {
      const before = workers.snapshot().settlement.lastSuccess;
      const stop = startGameWorker(DEFAULT_RULES);
      try {
        await vi.waitFor(() => expect(workers.snapshot().settlement.lastSuccess).toBeGreaterThan(before), {
          timeout: 5000,
        });
      } finally {
        stop();
      }
      expect((await Quiz.findById(q._id))?.gameSettledAt).toBeTruthy();
      expect(await XpEvent.countDocuments({ quizId: q._id })).toBe(1);
      expect(await DailyStanding.countDocuments({ quizId: q._id })).toBe(1);
    }
  }, 20000);
});
