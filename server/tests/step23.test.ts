import { it, describe, expect, vi, afterEach } from 'vitest';
import request from 'supertest';
import { readConfig } from '../src/config/env.js';
import { createApp } from '../src/app.js';
import { createMonitor, workers, runWorker } from '../src/modules/health/workers.js';
import { sendResend } from '../src/modules/auth/resend.js';
import { testDatabase } from './test-db.js';

const host = 'live.abc.mongodb.net';
const uri = (name = 'codecircle_prod', hostname = host) =>
  ['mongodb+srv://', 'test:test@', hostname, '/', name, '?retryWrites=true&w=majority'].join('');
const live = {
  NODE_ENV: 'production',
  CC_DEPLOYMENT: 'live',
  RESOURCE_STORAGE: 'mongo',
  MAIL_MODE: 'resend-api',
  APP_ORIGIN: 'https://quiz.codecircle.test',
  RENDER_EXTERNAL_URL: 'https://cc-beta.onrender.com',
  MONGODB_URI: uri(),
  CC_ATLAS_HOST: host,
  MAIL_FROM: 'beta@mail.codecircle.test',
  RESEND_API_KEY: 're_fixture_only_123',
  ADMIN_TOTP_SECRETS_JSON: JSON.stringify({ 'ops@codecircle.test': 'A'.repeat(32) }),
  BETA_INVITE_CODE: 'fixture-only-invite',
};
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe('split deployment', () => {
  it('accepts only the live browser origin, never mounts the client on Render', async () => {
    const cfg = readConfig(live);
    expect(cfg.allowedOrigins).toEqual([live.APP_ORIGIN]);
    expect(cfg.storage.mode).toBe('mongo');
    expect(cfg.freePilot).toBe(false);
    const app = createApp(
      cfg,
      () => 'connected',
      async () => true,
    );
    expect((await request(app).get('/dashboard')).status).toBe(404);
    expect((await request(app).get('/api/v1/me').set('Origin', live.APP_ORIGIN)).status).toBe(401);
    expect((await request(app).get('/api/v1/me').set('Origin', live.RENDER_EXTERNAL_URL)).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/operations')).status).toBe(401);
  });
  it('pauses application access during backups while retaining infrastructure probes', async () => {
    const app = createApp(
      readConfig({ ...live, CC_MAINTENANCE: 'true' }),
      () => 'connected',
      async () => true,
    );
    expect((await request(app).get('/api/v1/ready')).status).toBe(200);
    const r = await request(app).post('/api/v1/auth/register');
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('MAINTENANCE');
    expect((await request(app).get('/api/v1/me')).status).toBe(503);
  });
  it('rejects mixed credentials, test fixtures, insecure TLS and missing security settings', () => {
    for (const patch of [
      { MONGODB_URI: uri('codecircle_staging') },
      { CC_ATLAS_HOST: 'other.mongodb.net' },
      { MONGODB_URI: uri() + '&tls=false' },
      { MONGODB_URI: uri() + '&dbName=elsewhere' },
      { CC_DEPLOYMENT: 'unknown' },
      { CC_FREE_PILOT: 'true' },
      { MAIL_MODE: 'dev' },
      { MAIL_FROM: 'ops@resend.dev' },
      { RESEND_API_KEY: '' },
      { TEST_MONGODB_URI: 'test' },
      { APP_ORIGIN: live.RENDER_EXTERNAL_URL },
      { CLIENT_ORIGIN: '*' },
      { ADMIN_TOTP_SECRETS_JSON: '{}' },
      { BETA_INVITE_CODE: '' },
      { RESOURCE_STORAGE: 'local' },
      { VITE_API_ORIGIN: 'https://other.test' },
    ])
      expect(() => readConfig({ ...live, ...patch })).toThrow();
  });
  it('staging uses its own database and loopback development links only', () => {
    const staging = {
      CC_DEPLOYMENT: 'staging',
      NODE_ENV: 'development',
      RESOURCE_STORAGE: 'mongo',
      MAIL_MODE: 'dev',
      CC_ATLAS_HOST: 'staging.abc.mongodb.net',
      APP_ORIGIN: 'http://localhost:5173',
      MONGODB_URI: uri('codecircle_staging', 'staging.abc.mongodb.net'),
    };
    expect(readConfig(staging).requireDatabase).toBe(true);
    for (const patch of [
      { MONGODB_URI: uri() },
      { APP_ORIGIN: live.APP_ORIGIN },
      { RESEND_API_KEY: 'denied' },
      { CC_DEPLOYMENT: '' },
    ])
      expect(() => readConfig({ ...staging, ...patch })).toThrow();
    expect(() => testDatabase(uri())).toThrow();
    expect(() => testDatabase('mongodb://127.0.0.1:27017/codecircle_prod')).toThrow();
  });
  it('sends plain text through HTTPS with one reservation and stable retry identity', async () => {
    const reserve = vi.fn(async () => true);
    const fetcher = vi.fn(async (_url: string, _opts: RequestInit) => new Response('{}', { status: 200 }));
    fetcher.mockRejectedValueOnce(new TypeError('network'));
    vi.stubGlobal('fetch', fetcher);
    const mail = { from: live.MAIL_FROM, to: 'user@test.invalid', text: 'private token', subject: 'test' };
    expect(await sendResend('fixture', mail, 'reset', reserve)).toEqual({});
    expect(reserve).toHaveBeenCalledTimes(1);
    const [first, second] = fetcher.mock.calls;
    expect(first[0]).toBe('https://api.resend.com/emails');
    const h = new Headers(first[1].headers);
    expect(h.get('authorization')).toBe('Bearer fixture');
    expect(h.get('idempotency-key')).toMatch(/^[a-f0-9]{64}$/);
    expect(second[1].headers).toEqual(first[1].headers);
    expect(JSON.parse(first[1].body as string).text).toBe(mail.text);
    expect(first[1].redirect).toBe('error');
    fetcher.mockResolvedValueOnce(new Response('private response', { status: 429 }));
    await expect(sendResend('fixture', mail, 'reset', reserve)).rejects.toThrow(
      /^Email delivery unavailable$/,
    );
    await expect(sendResend('fixture', mail, 'verify', async () => false)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it('separates DB readiness from a redacted worker check', async () => {
    const app = createApp(
      readConfig(live),
      () => 'connected',
      async () => true,
    );
    workers.ok('expiry');
    workers.ok('settlement');
    const r = await request(app).get('/api/v1/workers');
    expect(r.body).toEqual({ status: 'ok' });
    expect(r.headers['cache-control']).toContain('no-store');
    workers.failed('expiry');
    expect((await request(app).get('/api/v1/workers')).status).toBe(503);
    expect((await request(app).get('/api/v1/ready')).status).toBe(200);
    workers.ok('expiry', true);
    expect(workers.healthy()).toBe(false);
    workers.ok('expiry');
    expect(workers.healthy(Date.now() + 61000)).toBe(false);
  });
  it('recovers after a failed worker tick and never overlaps jobs', async () => {
    vi.useFakeTimers();
    const m = createMonitor();
    const job = vi.fn(async () => {
      await new Promise((r) => setTimeout(r, 150));
      return false;
    });
    job.mockRejectedValueOnce(new Error('temporary'));
    const stop = runWorker('expiry', 100, job, m);
    await vi.advanceTimersByTimeAsync(250);
    expect(job).toHaveBeenCalledTimes(2);
    expect(m.snapshot().expiry.failures).toBe(1);
    expect(m.snapshot().expiry.consecutiveFailures).toBe(0);
    stop();
    await vi.advanceTimersByTimeAsync(500);
    expect(job).toHaveBeenCalledTimes(2);
  });
});
