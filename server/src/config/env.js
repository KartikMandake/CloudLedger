import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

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
  return Object.freeze({
    port,
    nodeEnv,
    clientOrigin,
    mongoUri: source.MONGODB_URI,
  });
}
