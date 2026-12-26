import { MailDay } from './modules/auth/resend.js';
import 'dotenv/config';
import { ModerationEvent } from './modules/security/moderation.routes.js';
import { log } from './middleware/logging.js';
import mongoose from 'mongoose';
import { readConfig } from './config/env.js';
import { connectDatabase, disconnectDatabase, databaseState } from './config/database.js';
import { User } from './modules/users/user.model.js';
import { Session } from './modules/auth/session.model.js';
import { Question, Quiz } from './modules/quizzes/content.models.js';
import { Attempt } from './modules/attempts/attempt.model.js';
import { startExpiryWorker } from './modules/attempts/attempt.service.js';
import { preparePilotFiles } from './modules/rewards/pilot-files.js';
import { rewardModels } from './modules/rewards/reward.models.js';
import { gameModels } from './modules/gamification/game.models.js';
import { startGameWorker } from './modules/gamification/game.service.js';
import { createApp } from './app.js';
async function main() {
  const config = readConfig(process.env);
  if (config.mongoUri) {
    await connectDatabase(config.mongoUri);
    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      console.error(
        'Sprint 8 requires a MongoDB replica set or Atlas (transactions); standalone MongoDB is unsupported.',
      );
      throw new Error('Transaction-capable database required');
    }
    await Promise.all([
      User.init(),
      Session.init(),
      Question.init(),
      Quiz.init(),
      Attempt.init(),
      ...gameModels.map((m) => m.init()),
      ...rewardModels.map((m) => m.init()),
      ModerationEvent.init(),
    ]);
    if (config.mailMode === 'resend-api') await MailDay.init();
    if (config.storage.mode === 'mongo') await preparePilotFiles();
    log('info', 'database_ready');
  } else {
    log('warn', 'database_not_configured');
  }
  const stopExpiry = config.mongoUri && !config.maintenance ? startExpiryWorker() : () => {};
  const stopGame = config.mongoUri && !config.maintenance ? startGameWorker(config.gameRules) : () => {};
  const app = createApp(
    config,
    () => databaseState(Boolean(config.mongoUri)),
    async () => {
      if (!mongoose.connection.db) return false;
      const result = await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
      return result.ok === 1;
    },
  );
  const server = app.listen(config.port, config.mailMode === 'dev' ? '127.0.0.1' : '0.0.0.0', () =>
    log('info', 'server_listening', { port: config.port }),
  );
  server.on('error', () => {
    console.error('API listener failed. Check whether the port is already in use.');
    void disconnectDatabase().finally(() => process.exit(1));
  });
  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    stopExpiry();
    stopGame();
    const deadline = setTimeout(() => process.exit(1), 10000);
    deadline.unref();
    server.close(() => {
      void disconnectDatabase().then(
        () => process.exit(0),
        () => process.exit(1),
      );
    });
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
main().catch(() => {
  console.error(
    'Startup failed. Check environment settings, MongoDB credentials, network access and database availability.',
  );
  process.exit(1);
});
