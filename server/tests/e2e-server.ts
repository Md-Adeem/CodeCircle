import { testDatabase } from './test-db.js';
// Test-only fixture server. Never included in server production build.
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { readConfig } from '../src/config/env.js';
import { User } from '../src/modules/users/user.model.js';
import { Session } from '../src/modules/auth/session.model.js';
import { Quiz, Question } from '../src/modules/quizzes/content.models.js';
import { Attempt } from '../src/modules/attempts/attempt.model.js';
import { gameModels } from '../src/modules/gamification/game.models.js';
import { Reward, rewardModels } from '../src/modules/rewards/reward.models.js';
import { ModerationEvent } from '../src/modules/security/moderation.routes.js';
import { hashPassword } from '../src/modules/auth/crypto.js';
import { preparePilotFiles } from '../src/modules/rewards/pilot-files.js';
import { createStorage, readStorageConfig } from '../src/modules/rewards/resource.storage.js';
import { DEFAULT_RULES } from '../src/modules/gamification/game.rules.js';
import { settleNextQuiz } from '../src/modules/gamification/game.service.js';
import { istDay } from '../src/modules/quizzes/content.validation.js';
async function main() {
  const uri = testDatabase(),
    secret = process.env.E2E_FIXTURE_SECRET;
  if (!uri || !secret || process.env.NODE_ENV === 'production')
    throw new Error('Disposable TEST_MONGODB_URI and fixture secret required');
  const name = 'codecircle_e2e_test_' + randomUUID().replace(/-/g, '');
  const dir = await mkdtemp(join(tmpdir(), 'cc-e2e-'));
  await mongoose.connect(uri, { dbName: name, serverSelectionTimeoutMS: 10000 });
  await Promise.all([
    User.init(),
    Session.init(),
    Quiz.init(),
    Question.init(),
    Attempt.init(),
    ...gameModels.map((m) => m.init()),
    ...rewardModels.map((m) => m.init()),
    ModerationEvent.init(),
  ]);
  const pilot = process.env.CC_PILOT_E2E === '1';
  const config = readConfig({
    NODE_ENV: 'test',
    RESOURCE_LOCAL_DIR: dir,
    ...(pilot
      ? { APP_ORIGIN: 'http://127.0.0.1:5000', CLIENT_ORIGIN: 'http://127.0.0.1:5000' }
      : process.env.CC_SPLIT_E2E === '1'
        ? { APP_ORIGIN: 'http://localhost:4173', CLIENT_ORIGIN: 'http://localhost:4173' }
        : {}),
  });
  if (pilot || process.env.CC_SPLIT_E2E === '1') {
    // Loopback-only test fixture. Production still requires HTTPS, TOTP and real email.
    config.freePilot = pilot;
    config.storage = readStorageConfig({ RESOURCE_STORAGE: 'mongo', CC_FREE_PILOT: 'true' });
    await preparePilotFiles();
  }
  await User.create({
    email: 'recovery@example.com',
    username: 'RecoveryPilot',
    usernameKey: 'recoverypilot',
    passwordHash: await hashPassword('BrowserPassword123!'),
    verifiedAt: new Date(),
  });
  await User.create({
    email: 'browser@example.com',
    username: 'BrowserPilot',
    usernameKey: 'browserpilot',
    passwordHash: await hashPassword('BrowserPassword123!'),
    verifiedAt: new Date(),
  });
  const questionId = new mongoose.Types.ObjectId(),
    now = Date.now(),
    quiz = await Quiz.create({
      title: 'Browser pilot quiz',
      questionIds: [questionId],
      opensAt: new Date(now - 10000),
      closesAt: new Date(now + 600000),
      durationMinutes: 5,
      status: 'published',
      publishedDay: istDay(new Date(now)),
      revision: 1,
      gameRules: DEFAULT_RULES,
      snapshot: [
        {
          questionId,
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
  const data = Buffer.from('Original test resource.\n'),
    storage = createStorage(config.storage),
    key = await storage.put(data, 'text/plain');
  await Reward.create({
    title: 'Pilot revision guide',
    description: 'A browser test fixture for redemption.',
    category: 'Practice',
    coinCost: 2,
    stock: 1,
    status: 'published',
    resource: {
      key,
      filename: 'pilot.txt',
      mime: 'text/plain',
      bytes: data.length,
      sha256: createHash('sha256').update(data).digest('hex'),
    },
  });
  const app = express();
  // These test-only endpoints sit outside the application middleware.
  const fixtureLimit = rateLimit({ windowMs: 60_000, limit: 30, legacyHeaders: false });
  app.get('/__fixture/info', fixtureLimit, (req, res) => {
    if (req.get('X-Fixture-Secret') !== secret) {
      res.sendStatus(403);
      return;
    }
    res.json({ quizId: String(quiz._id) });
  });
  app.post('/__fixture/close', fixtureLimit, async (req, res) => {
    if (req.get('X-Fixture-Secret') !== secret) {
      res.sendStatus(403);
      return;
    }
    if (await Attempt.exists({ quizId: quiz._id, status: 'active' })) {
      res.sendStatus(409);
      return;
    }
    await Quiz.updateOne({ _id: quiz._id }, { $set: { closesAt: new Date(Date.now() - 1000) } });
    await settleNextQuiz(DEFAULT_RULES);
    res.sendStatus(204);
  });
  app.use(createApp(config, () => (mongoose.connection.readyState === 1 ? 'connected' : 'disconnected')));
  const server = app.listen(5000, '127.0.0.1');
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    server.close();
    try {
      if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
      await mongoose.disconnect();
      await rm(dir, { recursive: true, force: true });
    } finally {
      process.exit(0);
    }
  }
  process.on('SIGINT', () => void stop());
  process.on('SIGTERM', () => void stop());
}
main().catch(() => {
  console.error('E2E fixture startup failed');
  process.exit(1);
});
