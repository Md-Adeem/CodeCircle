import { readFileSync } from 'node:fs';
const version = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const origin = new URL(process.argv[2] ?? process.env.SMOKE_ORIGIN ?? '');
if (
  origin.protocol !== 'https:' ||
  origin.username ||
  origin.password ||
  origin.pathname !== '/' ||
  origin.search ||
  origin.hash
)
  throw new Error('Supply a canonical HTTPS frontend origin');
async function get(path, options = {}) {
  return fetch(new URL(path, origin), {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
}
function check(ok, message) {
  if (!ok) throw new Error(message);
}
function noStore(r) {
  check(/\bno-store\b/i.test(r.headers.get('cache-control') ?? ''), 'API response must not be cached');
}
const page = await get('/dashboard');
check(page.ok && /text\/html/i.test(page.headers.get('content-type') ?? ''), 'SPA deep-link failed');
check(page.headers.get('x-frame-options') === 'DENY', 'Frontend security headers missing');
const html = await page.text();
check(
  html.includes('name="codecircle-version" content="' + version + '"') ||
    html.includes('content="' + version + '" name="codecircle-version"'),
  'Unexpected frontend release',
);
const health = await get('/api/v1/health');
check(health.ok, 'API health failed');
noStore(health);
const h = await health.json();
check(h.service === 'codecircle-api' && h.version === version, 'Unexpected API deployment/version');
const ready = await get('/api/v1/ready');
check(ready.ok && (await ready.json()).status === 'ready', 'API readiness failed');
noStore(ready);
const workers = await get('/api/v1/workers');
check(
  workers.ok && (await workers.json()).status === 'ok',
  'Worker check failed. Verify expiry and settlement status.',
);
noStore(workers);
for (const path of ['/api/v1/admin/operations', '/api/v1/me', '/api/v1/admin/pilot', '/api/v1/me/library']) {
  const r = await get(path);
  check(r.status === 401, 'Anonymous access not rejected: ' + path);
  noStore(r);
}
const cors = await get('/api/v1/me', { headers: { Origin: 'https://untrusted.invalid' } });
check(cors.status === 403 && !cors.headers.has('access-control-allow-origin'), 'Unexpected CORS behavior');
noStore(cors);
const csrf = await get('/api/v1/auth/logout', {
  method: 'POST',
  headers: { Origin: origin.origin, 'Content-Type': 'application/json' },
  body: '{}',
});
check(csrf.status === 403, 'Missing CSRF marker must be denied');
noStore(csrf);
console.log(
  'PASS: frontend/API version ' +
    version +
    ', readiness, workers, headers, anonymous access, CORS and CSRF. Authenticated and ingress/load checks remain separate.',
);
