import express from 'express';
import { mountPilotSite } from './middleware/pilot-site.js';
import { requestLog } from './middleware/logging.js';
import cors from 'cors';
import helmet from 'helmet';
import { quota } from './middleware/rate-limits.js';
import type { Config } from './config/env.js';
import { databaseState, type DatabaseState } from './config/database.js';
import { healthRoutes } from './modules/health/health.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { errorHandler, notFound } from './middleware/errors.js';
export function createApp(
  config: Config,
  getState: () => DatabaseState = () => databaseState(Boolean(config.mongoUri)),
  probe?: () => Promise<boolean>,
) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestLog);
  app.set('trust proxy', config.trustedProxyCidrs.length ? config.trustedProxyCidrs : false);
  app.use('/api/v1', (_req, res, next) => {
    res.set('Cache-Control', 'private, no-store, max-age=0');
    next();
  });
  app.use(
    helmet(
      config.freePilot
        ? {
            frameguard: { action: 'deny' },
            contentSecurityPolicy: {
              directives: {
                defaultSrc: ["'self'"],
                scriptSrc: ["'self'"],
                connectSrc: ["'self'"],
                imgSrc: ["'self'", 'data:', 'blob:'],
                objectSrc: ["'none'"],
                frameAncestors: ["'none'"],
                baseUri: ["'self'"],
              },
            },
          }
        : {},
    ),
  );
  app.use(
    cors({
      origin: (origin, cb) => {
        if (!origin || config.allowedOrigins.includes(origin)) {
          cb(null, true);
          return;
        }
        cb(new Error('ORIGIN_DENIED'));
      },
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'OPTIONS'],
      credentials: true,
      allowedHeaders: ['Content-Type', 'X-CodeCircle-Request'],
    }),
  );
  // Public infrastructure endpoints need no auth. Account routes apply additional limits.
  app.use('/api/v1', healthRoutes(getState, probe));
  if (config.maintenance) {
    app.use('/api/v1', (_req, res) => {
      res
        .set('Retry-After', '60')
        .status(503)
        .json({
          error: { code: 'MAINTENANCE', message: 'CodeCircle is temporarily paused for maintenance.' },
        });
    });
  }
  app.use('/api/v1', quota(60_000, 1800));
  const json = express.json({ limit: '64kb', inflate: false });
  app.use((req, res, next) => {
    if (req.method === 'POST' && /^\/api\/v1\/admin\/rewards\/[^/]+\/file\/?$/i.test(req.path)) {
      next();
      return;
    }
    json(req, res, next);
  });
  app.use('/api/v1', authRoutes(config, getState));
  if (config.freePilot) mountPilotSite(app);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
