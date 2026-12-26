import { workers } from './workers.js';
import { RELEASE_VERSION } from '../../version.js';
import { Router } from 'express';
import type { DatabaseState } from '../../config/database.js';
export function healthRoutes(getState: () => DatabaseState, probe?: () => Promise<boolean>) {
  const router = Router();
  router.get('/health', (_req, res) => {
    res
      .set('Cache-Control', 'private, no-store, max-age=0')
      .json({ status: 'ok', service: 'codecircle-api', version: RELEASE_VERSION, database: getState() });
  });
  router.get('/ready', async (_req, res) => {
    const database = getState();
    const ready = database === 'connected' && (!probe || (await probe().catch(() => false)));
    res
      .set('Cache-Control', 'private, no-store, max-age=0')
      .status(ready ? 200 : 503)
      .json({ status: ready ? 'ready' : 'not_ready', database });
  });
  router.get('/workers', (_req, res) => {
    const ok = getState() === 'connected' && workers.healthy();
    res
      .set('Cache-Control', 'private, no-store')
      .status(ok ? 200 : 503)
      .json({ status: ok ? 'ok' : 'degraded' });
  });
  return router;
}
