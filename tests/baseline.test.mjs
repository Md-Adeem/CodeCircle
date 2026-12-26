import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { trustedProxyRanges, normalizedNetwork } from '../server/src/config/proxy-policy.ts';
import { PasswordWorkQueue, PasswordWorkBusyError } from '../server/src/modules/auth/password-work.ts';
import { checkVercel, renderOrigin, expectedOrigin } from '../scripts/deployment-policy.mjs';
const env = {
  CC_DEPLOY_ENV: 'staging',
  CC_STAGING_API_ORIGIN: 'https://cc-stage.onrender.com',
  CC_PRODUCTION_API_ORIGIN: 'https://cc-prod.onrender.com',
  CC_DEPLOY_BRANCH: 'deploy/staging',
};
test('proxy defaults to socket; numeric trust/wildcards/broad CIDRs fail closed', () => {
  assert.deepEqual(trustedProxyRanges({}), []);
  for (const config of [
    { TRUST_PROXY_HOPS: '1' },
    { TRUSTED_PROXY_CIDRS: '127.0.0.1' },
    { TRUST_PROXY_CONFIRMED: 'true' },
    { TRUST_PROXY_CONFIRMED: 'true', TRUSTED_PROXY_CIDRS: '0.0.0.0/0' },
    { TRUST_PROXY_CONFIRMED: 'true', TRUSTED_PROXY_CIDRS: '::/0' },
    { TRUST_PROXY_CONFIRMED: 'true', TRUSTED_PROXY_CIDRS: '*' },
    { TRUST_PROXY_CONFIRMED: 'true', TRUSTED_PROXY_CIDRS: '10.0.0.0/99' },
  ])
    assert.throws(() => trustedProxyRanges(config));
  assert.deepEqual(
    trustedProxyRanges({
      TRUST_PROXY_CONFIRMED: 'true',
      TRUSTED_PROXY_CIDRS: '127.0.0.1, 2001:db8::/64,127.0.0.1',
    }),
    ['127.0.0.1', '2001:db8::/64'],
  );
});
test('IPv4 mapped aliases and IPv6 privacy addresses have stable quota keys', () => {
  assert.equal(normalizedNetwork('::ffff:192.0.2.1'), '192.0.2.1');
  assert.equal(normalizedNetwork('::FFFF:c000:201'), '192.0.2.1');
  assert.equal(normalizedNetwork('2001:db8:0000:00aa:1234::1'), normalizedNetwork('2001:db8:0:aa:ffff::2'));
  assert.notEqual(normalizedNetwork('2001:db8:0:ab::1'), normalizedNetwork('2001:db8:0:aa::1'));
  assert.equal(normalizedNetwork('invalid'), 'unknown');
});
test('bounded password queue rejects overload, recovers after work', async () => {
  const q = new PasswordWorkQueue(1, 1, 1000);
  let release;
  const pending = new Promise((r) => (release = r));
  const first = q.run(() => pending);
  const second = q.run(async () => 2);
  await assert.rejects(
    q.run(async () => 3),
    PasswordWorkBusyError,
  );
  release(1);
  assert.equal(await first, 1);
  assert.equal(await second, 2);
  assert.equal(await q.run(async () => 4), 4);
});
test('expired password queue work is never executed and failure releases slot', async () => {
  const q = new PasswordWorkQueue(1, 1, 20);
  let release;
  const first = q.run(() => new Promise((r) => (release = r)));
  let ran = false;
  await assert.rejects(
    q.run(async () => {
      ran = true;
    }),
    PasswordWorkBusyError,
  );
  release();
  await first;
  assert.equal(ran, false);
  await assert.rejects(
    q.run(async () => {
      throw Error('test');
    }),
    /test/,
  );
  assert.equal(await q.run(async () => 5), 5);
});
test('valid deployment mapping accepts exact staging origin, rejects cross-environment/preview', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  assert.throws(() => checkVercel(config, env));
  config.rewrites[0].destination = env.CC_STAGING_API_ORIGIN + '/api/:path*';
  assert.equal(checkVercel(config, env), env.CC_STAGING_API_ORIGIN);
  for (const bad of [
    { ...env, CC_DEPLOY_ENV: 'production' },
    { ...env, CC_PRODUCTION_API_ORIGIN: env.CC_STAGING_API_ORIGIN },
    { ...env, VITE_API_ORIGIN: 'https://other.test' },
    { ...env, CC_DEPLOY_ENV: 'production', VERCEL_ENV: 'preview' },
    { ...env, VERCEL_GIT_COMMIT_REF: 'wrong' },
  ])
    assert.throws(() => checkVercel(config, bad));
  const bad = structuredClone(config);
  bad.rewrites.reverse();
  assert.throws(() => checkVercel(bad, env));
  const missing = structuredClone(config);
  missing.headers = [];
  assert.throws(() => checkVercel(missing, env));
  assert.equal(expectedOrigin({ ...env, CC_DEPLOY_ENV: 'production' }), env.CC_PRODUCTION_API_ORIGIN);
  for (const badUrl of [
    'https://replace-me.invalid',
    'https://your-service.onrender.com',
    'http://cc-stage.onrender.com',
    'https://cc-stage.onrender.com/',
    'https://user@cc-stage.onrender.com',
  ])
    assert.throws(() => renderOrigin(badUrl));
});
test('all workspace release versions and lockfile agree', () => {
  const read = (p) => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
  const v = read('package.json').version,
    lock = read('package-lock.json');
  assert.equal(read('server/package.json').version, v);
  assert.equal(read('client/package.json').version, v);
  for (const p of ['', 'server', 'client']) assert.equal(lock.packages[p].version, v);
});
test('one approved Vercel web deployment needs no staging URL', () => {
  const settings = {
    CC_DEPLOY_ENV: 'production',
    CC_PRODUCTION_API_ORIGIN: 'https://live-api.onrender.com',
    CC_DEPLOY_BRANCH: 'pilot/free',
    VERCEL_GIT_COMMIT_REF: 'pilot/free',
    VERCEL_ENV: 'production',
    VERCEL: '1',
  };
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)));
  config.rewrites[0].destination = settings.CC_PRODUCTION_API_ORIGIN + '/api/:path*';
  assert.equal(checkVercel(config, settings), settings.CC_PRODUCTION_API_ORIGIN);
  for (const patch of [
    { VERCEL_ENV: 'preview' },
    { VERCEL_GIT_COMMIT_REF: 'untrusted' },
    { CC_DEPLOY_ENV: 'staging' },
    { CC_DEPLOY_BRANCH: '' },
    { VITE_API_ORIGIN: 'https://direct.test' },
  ]) {
    assert.throws(() => checkVercel(config, { ...settings, ...patch }));
  }
});
