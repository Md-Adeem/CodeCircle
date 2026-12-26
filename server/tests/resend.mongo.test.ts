import { testDatabase } from './test-db.js';
import { beforeAll, afterAll, afterEach, it, describe, expect, vi } from 'vitest';
import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { MailDay, reserveMail } from '../src/modules/auth/resend.js';
import { verificationMailer } from '../src/modules/auth/mail.js';
import { readConfig } from '../src/config/env.js';
const uri = testDatabase(),
  suite = uri ? describe : describe.skip;
suite('durable provider reservations', () => {
  const name = 'codecircle_mail_test_' + randomUUID().replace(/-/g, '');
  beforeAll(async () => {
    await mongoose.connect(uri!, { dbName: name });
    await MailDay.init();
  });
  afterEach(() => vi.unstubAllGlobals());
  afterAll(async () => {
    if (mongoose.connection.name === name) await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
  it('enforces quotas atomically, leaves recovery capacity and rolls over at UTC midnight', async () => {
    const now = new Date('2030-05-01T23:59:59Z');
    expect(await reserveMail('verify', now)).toBe(true);
    await MailDay.updateOne({ _id: '2030-05-01' }, { $set: { total: 83 } });
    const group = await Promise.all(Array.from({ length: 10 }, () => reserveMail('verify', now)));
    expect(group.filter(Boolean)).toHaveLength(1);
    const resets = await Promise.all(Array.from({ length: 18 }, () => reserveMail('reset', now)));
    expect(resets.filter(Boolean)).toHaveLength(12);
    expect((await MailDay.findById('2030-05-01'))?.total).toBe(96);
    expect(await reserveMail('verify', new Date('2030-05-02T00:00:00Z'))).toBe(true);
  });
  it('builds both links from APP_ORIGIN without exposing tokens in the response', async () => {
    const mock = vi.fn(async (_url: string, _options: RequestInit) => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', mock);
    const cfg = readConfig({ NODE_ENV: 'test' });
    const send = verificationMailer({
      ...cfg,
      mailMode: 'resend-api',
      resendApiKey: 'fixture',
      appOrigin: 'https://site.test',
      smtp: { ...cfg.smtp, from: 'sender@mail.site.test' },
    });
    for (const mode of ['verify', 'reset'] as const) {
      expect(await send('recipient@site.test', 'a'.repeat(64), mode)).toEqual({});
      expect(JSON.parse(mock.mock.calls.at(-1)![1].body as string).text).toContain(
        'https://site.test/' +
          (mode === 'verify' ? 'verify-email' : 'reset-password') +
          '#token=' +
          'a'.repeat(64),
      );
    }
  });
});
