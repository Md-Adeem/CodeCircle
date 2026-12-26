import { editionEnv } from './edition.js';
import { trustedProxyRanges } from './proxy-policy.js';
import { readAdminSecrets } from '../modules/security/totp.js';
import { z } from 'zod';
import { readStorageConfig, type StorageConfig } from '../modules/rewards/resource.storage.js';
import { readGameRules } from '../modules/gamification/game.config.js';
import type { GameRules } from '../modules/gamification/game.rules.js';
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173,http://localhost:4173'),
  MONGODB_URI: z
    .string()
    .trim()
    .default('')
    .refine((v) => v === '' || /^mongodb(?:\+srv)?:\/\//.test(v), 'Must be a MongoDB connection URI'),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  MAIL_MODE: z.enum(['dev', 'smtp', 'brevo-api', 'resend-api']).default('dev'),
  RESEND_API_KEY: z.string().trim().default(''),
  BREVO_API_KEY: z.string().trim().default(''),
  CC_MAINTENANCE: z.enum(['true', 'false']).default('false'),
  CC_FREE_PILOT: z.enum(['true', 'false']).default('false'),
  SMTP_HOST: z.string().default(''),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  MAIL_FROM: z.string().default(''),
  REQUIRE_DATABASE: z
    .enum(['true', 'false'])
    .default('false')
    .transform((v) => v === 'true'),
});
export type Config = {
  adminTotpSecrets?: ReadonlyMap<string, string>;
  betaInviteCode?: string;
  storage: StorageConfig;
  gameRules: GameRules;
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  allowedOrigins: string[];
  mongoUri: string;
  requireDatabase: boolean;
  appOrigin: string;
  mailMode: 'dev' | 'smtp' | 'brevo-api' | 'resend-api';
  resendApiKey: string;
  freePilot: boolean;
  maintenance: boolean;
  brevoApiKey: string;
  smtp: { host: string; port: number; secure: boolean; user: string; password: string; from: string };
  trustedProxyCidrs: string[];
};
export function readConfig(input: NodeJS.ProcessEnv): Config {
  input = editionEnv(input);
  // Only use deployment metadata for canonical links. Never trust host headers.
  if (input.CC_FREE_PILOT === 'true') {
    const origin = input.RENDER_EXTERNAL_URL || input.APP_ORIGIN;
    if (
      !origin ||
      !origin.startsWith('https://') ||
      (input.APP_ORIGIN && input.APP_ORIGIN !== origin) ||
      (input.CLIENT_ORIGIN && input.CLIENT_ORIGIN !== origin)
    )
      throw new Error('The pilot needs one matching canonical HTTPS origin');
    if (
      input.NODE_ENV !== 'production' ||
      input.MAIL_MODE !== 'brevo-api' ||
      input.RESOURCE_STORAGE !== 'mongo' ||
      input.VITE_API_ORIGIN
    )
      throw new Error(
        'Pilot requires production mode, Brevo API, Mongo file storage and a same-origin client',
      );
    input = { ...input, APP_ORIGIN: origin, CLIENT_ORIGIN: origin };
  }
  const r = schema.safeParse(input);
  if (!r.success)
    throw new Error(
      `Invalid environment configuration: ${r.error.issues.map((i) => i.path.join('.')).join(', ')}`,
    );
  const d = r.data;
  const allowedOrigins = d.CLIENT_ORIGIN.split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .map((v) => {
      try {
        const u = new URL(v);
        if (
          !['http:', 'https:'].includes(u.protocol) ||
          u.username ||
          u.password ||
          u.pathname !== '/' ||
          u.search ||
          u.hash
        )
          throw new Error();
        if (d.NODE_ENV === 'production' && u.protocol !== 'https:') throw new Error();
        return u.origin;
      } catch {
        throw new Error('CLIENT_ORIGIN must contain valid HTTP(S) origins (HTTPS in production)');
      }
    });
  const requireDatabase = d.REQUIRE_DATABASE || d.NODE_ENV === 'production';
  if (requireDatabase && !d.MONGODB_URI)
    throw new Error('MONGODB_URI is required when database access is mandatory');
  if (d.MONGODB_URI && !input.CC_DEPLOYMENT && /\/codecircle_(prod|staging)(?:\?|$)/i.test(d.MONGODB_URI))
    throw Error('Set CC_DEPLOYMENT for a managed CodeCircle database');
  const appUrl = new URL(d.APP_ORIGIN);
  if (appUrl.origin !== d.APP_ORIGIN || !allowedOrigins.includes(d.APP_ORIGIN))
    throw new Error('APP_ORIGIN must be an exact allowed origin (no trailing slash)');
  if (
    d.MAIL_MODE === 'dev' &&
    allowedOrigins.some((origin) => !['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname))
  )
    throw new Error('Dev email mode is restricted to loopback origins');
  if (d.NODE_ENV === 'production' && d.MAIL_MODE === 'dev')
    throw new Error('Production requires real email delivery');
  if (
    d.MAIL_MODE === 'resend-api' &&
    (!/^re_[A-Za-z0-9_-]{10,}$/.test(d.RESEND_API_KEY) ||
      !z.string().email().safeParse(d.MAIL_FROM).success ||
      /@resend\.dev$/i.test(d.MAIL_FROM))
  )
    throw Error('Use a Resend sending key and a verified sender domain');
  if (d.MAIL_MODE === 'brevo-api' && (!d.BREVO_API_KEY || !z.string().email().safeParse(d.MAIL_FROM).success))
    throw new Error('Set BREVO_API_KEY and a verified MAIL_FROM email address');
  if (d.MAIL_MODE === 'smtp' && (!d.SMTP_HOST || !d.SMTP_USER || !d.SMTP_PASSWORD || !d.MAIL_FROM))
    throw new Error('SMTP settings are required');
  const adminTotpSecrets = readAdminSecrets(input.ADMIN_TOTP_SECRETS_JSON);
  const betaInviteCode = input.BETA_INVITE_CODE?.trim() ?? '';
  if (betaInviteCode && (betaInviteCode.length < 16 || betaInviteCode.length > 128))
    throw new Error('BETA_INVITE_CODE must contain 16–128 characters');
  if (d.NODE_ENV === 'production') {
    if (!adminTotpSecrets.size) throw new Error('Production requires administrator TOTP secrets');
    if (!betaInviteCode) throw new Error('Production beta requires a registration invite code');
    if (allowedOrigins.length !== 1)
      throw new Error('Production beta uses one canonical HTTPS frontend origin');
    if (!/^mongodb\+srv:\/\//.test(d.MONGODB_URI))
      throw new Error('Production beta requires an Atlas SRV connection');
    const atlasUrl = new URL(d.MONGODB_URI);
    if (!atlasUrl.username || !atlasUrl.password || atlasUrl.pathname === '/' || !atlasUrl.pathname)
      throw new Error('Use an authenticated Atlas URI with an explicit database name');
    for (const [key, value] of atlasUrl.searchParams)
      if (
        (/^(tls|ssl)$/i.test(key) && value.toLowerCase() === 'false') ||
        (/^(tlsAllowInvalidCertificates|tlsAllowInvalidHostnames|tlsInsecure)$/i.test(key) &&
          value.toLowerCase() === 'true')
      )
        throw new Error('Production requires verified MongoDB TLS');
    if (d.MAIL_MODE === 'smtp' && d.SMTP_PORT === 465 && !d.SMTP_SECURE)
      throw new Error('SMTP port 465 requires SMTP_SECURE=true');
    if (/localhost|example\.com|\.invalid/i.test(appUrl.hostname))
      throw new Error('Set the actual production frontend origin');
  }
  return {
    maintenance: d.CC_MAINTENANCE === 'true',
    resendApiKey: d.RESEND_API_KEY,
    freePilot: d.CC_FREE_PILOT === 'true',
    brevoApiKey: d.BREVO_API_KEY,
    adminTotpSecrets,
    betaInviteCode,
    storage: readStorageConfig(input),
    gameRules: readGameRules(input.GAME_RULES_JSON),
    appOrigin: d.APP_ORIGIN,
    mailMode: d.MAIL_MODE,
    smtp: {
      host: d.SMTP_HOST,
      port: d.SMTP_PORT,
      secure: d.SMTP_SECURE,
      user: d.SMTP_USER,
      password: d.SMTP_PASSWORD,
      from: d.MAIL_FROM,
    },
    trustedProxyCidrs: trustedProxyRanges(input),
    nodeEnv: d.NODE_ENV,
    port: d.PORT,
    allowedOrigins,
    mongoUri: d.MONGODB_URI,
    requireDatabase,
  };
}
