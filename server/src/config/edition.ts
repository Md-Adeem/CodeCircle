// The public site is explicitly configured. Neither Host nor Render's internal
// service address is trusted to generate links or set credentialed origins.
export function editionEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const mode = env.CC_DEPLOYMENT;
  if (!mode) {
    if (env.MAIL_MODE === 'resend-api' || env.RESEND_API_KEY)
      throw Error('Select the live deployment for Resend');
    return env;
  }
  if (mode !== 'live' && mode !== 'staging') throw Error('Unknown deployment environment');
  if (env.CC_FREE_PILOT === 'true' || env.TEST_MONGODB_URI || env.VITE_API_ORIGIN || env.E2E_FIXTURE_SECRET)
    throw Error('Do not mix test, legacy or browser settings with this deployment');
  const live = mode === 'live';
  const expectedDb = live ? 'codecircle_prod' : 'codecircle_staging';
  const origin = env.APP_ORIGIN;
  if (!origin || (env.CLIENT_ORIGIN && env.CLIENT_ORIGIN !== origin))
    throw Error('One explicit browser origin is required');
  if (live) {
    if (
      env.NODE_ENV !== 'production' ||
      env.MAIL_MODE !== 'resend-api' ||
      !origin.startsWith('https://') ||
      origin === env.RENDER_EXTERNAL_URL ||
      new URL(origin).hostname.endsWith('.onrender.com')
    )
      throw Error('Use production mode, Resend HTTPS and the canonical Vercel frontend');
  } else if (
    env.NODE_ENV !== 'development' ||
    env.MAIL_MODE !== 'dev' ||
    env.RESEND_API_KEY ||
    env.RENDER_EXTERNAL_URL ||
    !/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)
  ) {
    throw Error('Staging is loopback only and uses local verification links');
  }
  if (env.RESOURCE_STORAGE !== 'mongo') throw Error('Select MongoDB private file storage');
  let uri: URL;
  try {
    uri = new URL(env.MONGODB_URI ?? '');
  } catch {
    throw Error('Invalid database connection settings');
  }
  if (
    uri.protocol !== 'mongodb+srv:' ||
    !uri.username ||
    !uri.password ||
    uri.port ||
    uri.hash ||
    !/^[a-z0-9.-]+\.mongodb\.net$/i.test(uri.hostname) ||
    uri.hostname !== env.CC_ATLAS_HOST ||
    uri.pathname !== '/' + expectedDb
  )
    throw Error('Check the pinned Atlas hostname, credentials and database name for ' + mode);
  for (const [k, v] of uri.searchParams) {
    if (
      !['retrywrites', 'w', 'appname', 'authsource', 'readpreference', 'tls', 'ssl'].includes(
        k.toLowerCase(),
      ) ||
      (/^(ssl|tls)$/i.test(k) && v !== 'true') ||
      (/^readpreference$/i.test(k) && v !== 'primary') ||
      (/^w$/i.test(k) && v !== 'majority')
    )
      throw Error('Use the recommended Atlas URI settings');
  }
  return { ...env, CLIENT_ORIGIN: origin, REQUIRE_DATABASE: 'true' };
}
