import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';
import cron from 'node-cron';

dotenv.config({
  path: fileURLToPath(new URL('../../.env', import.meta.url)),
  quiet: true,
});

export function loadConfig(source = process.env) {
  const port = Number(source.PORT || 5000);
  const nodeEnv = source.NODE_ENV || 'development';
  const clientOrigin = source.CLIENT_ORIGIN || 'http://localhost:5173';
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }
  if (!['development', 'test', 'production'].includes(nodeEnv)) {
    throw new Error('NODE_ENV must be development, test, or production.');
  }
  let origin;
  try {
    origin = new URL(clientOrigin);
  } catch {
    throw new Error('CLIENT_ORIGIN must be a valid HTTP(S) origin.');
  }
  if (
    !['http:', 'https:'].includes(origin.protocol) ||
    origin.origin !== clientOrigin
  ) {
    throw new Error(
      'CLIENT_ORIGIN must be an HTTP(S) origin without a path or trailing slash.',
    );
  }
  if (!/^mongodb(\+srv)?:\/\//.test(source.MONGODB_URI || '')) {
    throw new Error(
      'Set MONGODB_URI in server/.env to a valid MongoDB connection URI.',
    );
  }
  for (const name of ['JWT_SECRET', 'CSRF_SECRET']) {
    if (
      typeof source[name] !== 'string' ||
      source[name].length < 64 ||
      /change|replace|example/i.test(source[name])
    ) {
      throw new Error(
        `${name} must contain at least 64 characters generated securely; configure server/.env.`,
      );
    }
  }
  if (source.JWT_SECRET === source.CSRF_SECRET)
    throw new Error('JWT_SECRET and CSRF_SECRET must be different.');
  const authTtlSeconds = Number(source.AUTH_TTL_SECONDS || 3600);
  if (
    !Number.isInteger(authTtlSeconds) ||
    authTtlSeconds < 300 ||
    authTtlSeconds > 86400
  ) {
    throw new Error(
      'AUTH_TTL_SECONDS must be an integer between 300 and 86400.',
    );
  }
  if (nodeEnv === 'production' && origin.protocol !== 'https:') {
    throw new Error('Production CLIENT_ORIGIN must use HTTPS.');
  }
  const demoSyncEnabled = source.DEMO_SYNC_ENABLED || 'false';
  const demoSyncCron = source.DEMO_SYNC_CRON || '0 2 * * *';
  if (
    !['true', 'false'].includes(demoSyncEnabled) ||
    !cron.validate(demoSyncCron)
  )
    throw new Error(
      'Use DEMO_SYNC_ENABLED=true/false and a valid DEMO_SYNC_CRON expression.',
    );
  const testAuthLimit =
    nodeEnv === 'test' && source.TEST_AUTH_RATE_LIMIT_MAX
      ? Number(source.TEST_AUTH_RATE_LIMIT_MAX)
      : null;
  const rawTrustProxy = source.TRUST_PROXY ?? 'false';
  let trustProxy;
  if (rawTrustProxy === 'false' || rawTrustProxy === '0') {
    trustProxy = false;
  } else if (/^[1-5]$/.test(rawTrustProxy)) {
    trustProxy = Number(rawTrustProxy);
  } else {
    throw new Error(
      'TRUST_PROXY must be false or a reverse-proxy hop count integer between 1 and 5.',
    );
  }
  const serveClientRaw = source.SERVE_CLIENT || 'false';
  if (!['true', 'false'].includes(serveClientRaw)) {
    throw new Error('SERVE_CLIENT must be true or false.');
  }
  return Object.freeze({
    port,
    nodeEnv,
    clientOrigin,
    mongoUri: source.MONGODB_URI,
    jwtSecret: source.JWT_SECRET,
    csrfSecret: source.CSRF_SECRET,
    authTtlSeconds,
    demoSyncEnabled: demoSyncEnabled === 'true',
    demoSyncCron,
    trustProxy,
    serveClient: serveClientRaw === 'true',
    ...(Number.isInteger(testAuthLimit) && testAuthLimit > 0
      ? { authGeneralRateLimitMax: testAuthLimit }
      : {}),
  });
}
