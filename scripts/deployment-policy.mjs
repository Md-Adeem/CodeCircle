export function renderOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error('Use an explicit canonical HTTPS Render origin');
  }
  if (
    url.origin !== value ||
    url.protocol !== 'https:' ||
    url.port ||
    !/^[a-z0-9-]+\.onrender\.com$/.test(url.hostname) ||
    /^(your-|replace-|example-|placeholder-)/.test(url.hostname)
  )
    throw Error('Use an actual canonical HTTPS Render origin (no trailing slash)');
  return url.origin;
}
export function expectedOrigin(env) {
  const prod = renderOrigin(env.CC_PRODUCTION_API_ORIGIN);
  const stage = env.CC_STAGING_API_ORIGIN ? renderOrigin(env.CC_STAGING_API_ORIGIN) : undefined;
  if (!stage && (env.CC_DEPLOY_ENV !== 'production' || (env.VERCEL_ENV && env.VERCEL_ENV !== 'production')))
    throw Error('Local staging has no hosted preview API');
  if (env.VERCEL && (!env.VERCEL_ENV || !env.CC_DEPLOY_BRANCH))
    throw Error('Expose Vercel system settings and pin the branch');
  if (stage === prod) throw Error('Staging and production APIs must be distinct');
  if (!['staging', 'production'].includes(env.CC_DEPLOY_ENV))
    throw Error('Set CC_DEPLOY_ENV to staging or production');
  if (env.VERCEL_ENV === 'preview' && env.CC_DEPLOY_ENV !== 'staging')
    throw Error('Preview may only use staging');
  if (env.VERCEL_GIT_COMMIT_REF && env.VERCEL_GIT_COMMIT_REF !== env.CC_DEPLOY_BRANCH)
    throw Error('Unexpected deployment branch; set approved CC_DEPLOY_BRANCH');
  if (env.VERCEL_ENV && env.CC_DEPLOY_ENV === 'production' && !env.CC_DEPLOY_BRANCH)
    throw Error('Set approved CC_DEPLOY_BRANCH for production');
  if (env.VITE_API_ORIGIN) throw Error('VITE_API_ORIGIN must be empty for production same-origin cookies');
  return env.CC_DEPLOY_ENV === 'staging' ? stage : prod;
}
export function checkVercel(config, env) {
  const expected = expectedOrigin(env);
  if (
    config.rewrites?.length !== 2 ||
    config.rewrites[0]?.source !== '/api/:path*' ||
    config.rewrites[0]?.destination !== expected + '/api/:path*' ||
    config.rewrites[1]?.source !== '/(.*)' ||
    config.rewrites[1]?.destination !== '/index.html'
  )
    throw Error('API rewrite must point to the selected environment before SPA fallback');
  const apiHeaders = config.headers?.find((h) => h.source === '/api/:path*')?.headers ?? [];
  const cache = apiHeaders.find((h) => h.key.toLowerCase() === 'cache-control')?.value ?? '';
  if (!/\bprivate\b/i.test(cache) || !/\bno-store\b/i.test(cache))
    throw Error('API rewrite must disable caching');
  if (config.git?.deploymentEnabled !== false) throw Error('Manual reviewed deployments are required');
  return expected;
}
