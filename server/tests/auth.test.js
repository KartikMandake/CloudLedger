import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { loadConfig } from '../src/config/env.js';
import { authSettings } from '../src/config/auth.js';
import {
  registerSchema,
  loginSchema,
} from '../src/validators/auth.validator.js';
import { validateAuth } from '../../client/src/utils/auth-validation.js';

const secrets = () => ({
  JWT_SECRET: randomBytes(32).toString('hex'),
  CSRF_SECRET: randomBytes(32).toString('hex'),
});
const registration = {
  displayName: 'Test User',
  workspaceName: 'Test Workspace',
  email: ' USER@example.com ',
  password: 'a long test-only passphrase',
};

test('registration normalizes identity and rejects extra authority fields', () => {
  assert.equal(registerSchema.parse(registration).email, 'user@example.com');
  assert.equal(
    registerSchema.safeParse({
      ...registration,
      workspaceId: 'untrusted',
      role: 'admin',
    }).success,
    false,
  );
});

test('registration validates email, names, password length and bcrypt byte limit', () => {
  for (const input of [
    { email: 'invalid' },
    { password: 'short' },
    { password: '😀'.repeat(19) },
    { displayName: ' ' },
    { workspaceName: ' ' },
    { email: { $ne: null } },
  ])
    assert.equal(
      registerSchema.safeParse({ ...registration, ...input }).success,
      false,
    );
  assert.equal(
    registerSchema.safeParse({ ...registration, password: 'x'.repeat(72) })
      .success,
    true,
  );
  assert.equal(
    loginSchema.safeParse({ email: 'user@example.com', password: 'x' }).success,
    true,
  );
});

test('frontend validation reports useful field errors before submission', () => {
  assert.deepEqual(
    Object.keys(
      validateAuth(
        { email: 'bad', password: 'short', displayName: '', workspaceName: '' },
        true,
      ),
    ).sort(),
    ['displayName', 'email', 'password', 'workspaceName'],
  );
  assert.deepEqual(
    validateAuth({ ...registration, email: 'user@example.com' }, true),
    {},
  );
});

test('configuration requires independent secrets and bounded token expiry', () => {
  const base = {
    MONGODB_URI: 'mongodb://127.0.0.1/cloudledger_test',
    ...secrets(),
  };
  assert.equal(loadConfig(base).authTtlSeconds, 3600);
  assert.throws(() => loadConfig({ ...base, JWT_SECRET: '' }), /JWT_SECRET/);
  assert.throws(
    () => loadConfig({ ...base, CSRF_SECRET: base.JWT_SECRET }),
    /different/,
  );
  assert.throws(
    () => loadConfig({ ...base, AUTH_TTL_SECONDS: '0' }),
    /AUTH_TTL_SECONDS/,
  );
  assert.throws(() => loadConfig({ ...base, NODE_ENV: 'production' }), /HTTPS/);
});

test('cookie settings use host-only HTTP-only cookies, with Secure and host prefixes in production', () => {
  const development = authSettings({ nodeEnv: 'development' });
  const production = authSettings({ nodeEnv: 'production' });
  assert.equal(development.cookie.httpOnly, true);
  assert.equal(development.cookie.secure, false);
  assert.equal(production.cookie.secure, true);
  assert.equal(production.cookie.sameSite, 'lax');
  assert.equal(production.cookie.path, '/');
  assert.equal(production.cookie.domain, undefined);
  assert.ok(production.names.auth.startsWith('__Host-'));
});
