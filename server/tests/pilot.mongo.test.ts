import { testDatabase } from './test-db.js';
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
import { gameModels, CoinTransaction, DailyStanding } from '../src/modules/gamification/game.models.js';
import { rewardModels, Reward, Entitlement } from '../src/modules/rewards/reward.models.js';
import { settleNextQuiz } from '../src/modules/gamification/game.service.js';
import { DEFAULT_RULES } from '../src/modules/gamification/game.rules.js';
import { istDay } from '../src/modules/quizzes/content.validation.js';
import { digest, newToken } from '../src/modules/auth/crypto.js';
const uri = testDatabase(),
  suite = uri && process.env.RUN_PILOT_LOAD === '1' ? describe : describe.skip;
suite('60 concurrent students (isolated replica-set database)', () => {
  const name = 'codecircle_pilot_test_' + randomUUID().replace(/-/g, '');
  const app = createApp(readConfig({ NODE_ENV: 'test' }), () =>
    mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
  );
  const tokens: string[] = [];
  let quizId: string, rewardId: string;
  const timings: number[] = [];
  async function write(i: number, method: 'post' | 'put', path: string, body: object) {
    const start = performance.now();
    const r = await request(app)
      [method]('/api/v1' + path)
      .set('Cookie', `cc_session=${tokens[i]}`)
      .set('Origin', 'http://localhost:5173')
      .set('X-CodeCircle-Request', '1')
      .send(body);
    timings.push(performance.now() - start);
    return r;
  }
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: name, serverSelectionTimeoutMS: 10000, maxPoolSize: 20 });
    await Promise.all([
      User.init(),
      Session.init(),
      Quiz.init(),
      Question.init(),
      Attempt.init(),
      ...gameModels.map((m) => m.init()),
      ...rewardModels.map((m) => m.init()),
    ]);
    const users = await User.insertMany(
      Array.from({ length: 60 }, (_, i) => ({
        email: `pilot${i}@example.com`,
        username: `Pilot${i}`,
        usernameKey: `pilot${i}`,
        passwordHash: 'test-fixture-only',
        verifiedAt: new Date(),
      })),
    );
    await Session.insertMany(
      users.map((u) => {
        const t = newToken();
        tokens.push(t);
        return { userId: u._id, tokenHash: digest(t), expiresAt: new Date(Date.now() + 600000) };
      }),
    );
    const qid = new mongoose.Types.ObjectId(),
      now = new Date();
    const quiz = await Quiz.create({
      title: 'Pilot concurrency fixture',
      questionIds: [qid],
      opensAt: new Date(+now - 60000),
      closesAt: new Date(+now + 300000),
      durationMinutes: 4,
      status: 'published',
      publishedDay: istDay(now),
      revision: 1,
      gameRules: DEFAULT_RULES,
      snapshot: [
        {
          questionId: qid,
          questionRevision: 0,
          prompt: 'What is two plus two?',
          topic: 'Arithmetic',
          difficulty: 'easy',
          options: ['3', '4', '5', '6'],
          correctIndex: 1,
          explanation: 'Two plus two equals four.',
        },
      ],
    });
    quizId = String(quiz._id);
    const reward = await Reward.create({
      title: 'Fixture',
      description: 'Test only',
      category: 'Test',
      coinCost: 2,
      stock: 1,
      status: 'published',
      resource: {
        key: randomUUID(),
        filename: 'test.txt',
        mime: 'text/plain',
        bytes: 1,
        sha256: '0'.repeat(64),
      },
    });
    rewardId = String(reward._id);
  }, 30000);
  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1 && mongoose.connection.name === name)
        await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  }, 20000);
  it('starts, autosaves and submits 60 attempts, settles once and sells only one stock unit', async () => {
    const indices = Array.from({ length: 60 }, (_, i) => i);
    const starts = await Promise.all(indices.map((i) => write(i, 'post', `/quizzes/${quizId}/attempts`, {})));
    expect(starts.every((r) => r.status === 201)).toBe(true);
    const ids = starts.map((r) => r.body.attempt.id as string);
    expect(new Set(ids).size).toBe(60);
    const saves = await Promise.all(
      indices.map((i) =>
        write(i, 'put', `/attempts/${ids[i]}/answers`, {
          compact: true,
          revision: 0,
          questionIndex: 0,
          optionIndex: 1,
        }),
      ),
    );
    expect(saves.every((r) => r.status === 200)).toBe(true);
    const submits = await Promise.all(
      indices.map((i) => write(i, 'post', `/attempts/${ids[i]}/submit`, { revision: 1 })),
    );
    expect(submits.every((r) => r.status === 200)).toBe(true);
    await Quiz.updateOne({ _id: quizId }, { $set: { closesAt: new Date(Date.now() - 1000) } });
    await Promise.all([settleNextQuiz(DEFAULT_RULES), settleNextQuiz(DEFAULT_RULES)]);
    expect(await DailyStanding.countDocuments()).toBe(60);
    expect(await settleNextQuiz(DEFAULT_RULES)).toBe(false);
    const redemption = await Promise.all(
      indices.map((i) => write(i, 'post', `/rewards/${rewardId}/redeem`, { expectedCost: 2 })),
    );
    expect(redemption.filter((r) => r.status === 201).length).toBe(1);
    expect(redemption.every((r) => [201, 409].includes(r.status))).toBe(true);
    expect(await Entitlement.countDocuments()).toBe(1);
    expect((await Reward.findById(rewardId))?.stock).toBe(0);
    for (const user of await User.find().lean()) {
      const ledger = await CoinTransaction.find({ userId: user._id }).lean();
      expect(user.coins).toBe(ledger.reduce((s, e) => s + e.amount, 0));
      expect(user.coins).toBeGreaterThanOrEqual(0);
    }
    timings.sort((a, b) => a - b);
    console.log(
      JSON.stringify({
        metric: 'pilot_in_process_p95_ms',
        requests: timings.length,
        p95: Math.round(timings[Math.ceil(timings.length * 0.95) - 1]),
      }),
    );
  }, 180000);
});
