import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadConfig } from '../src/config/env.js';

const app = createApp({ nodeEnv: 'test' });

test('health endpoint returns the standard envelope and liveness information', async () => {
  const { body, headers } = await request(app)
    .get('/api/health')
    .expect(200)
    .expect('Content-Type', /json/);
  assert.equal(body.success, true);
  assert.equal(body.data.service, 'cloudledger-api');
  assert.equal(body.data.status, 'ok');
  assert.equal(body.data.database, 'disconnected');
  assert.ok(Number.isFinite(Date.parse(body.data.timestamp)));
  assert.ok(headers['x-content-type-options']);
  assert.equal(headers['x-powered-by'], undefined);
});

test('CORS permits the configured frontend origin', async () => {
  const response = await request(app)
    .get('/api/health')
    .set('Origin', 'http://localhost:5173')
    .expect(200);
  assert.equal(
    response.headers['access-control-allow-origin'],
    'http://localhost:5173',
  );
});

test('unknown API route returns a standardized 404', async () => {
  const { body } = await request(app).get('/api/missing').expect(404);
  assert.equal(body.success, false);
  assert.equal(body.error.code, 'NOT_FOUND');
  assert.equal(body.data, null);
});

test('malformed JSON returns a safe 400 response', async () => {
  const { body } = await request(app)
    .post('/api/health')
    .set('Content-Type', 'application/json')
    .send('{')
    .expect(400);
  assert.equal(body.error.code, 'INVALID_JSON');
});

test('oversized JSON returns a safe 413 response', async () => {
  const { body } = await request(app)
    .post('/api/health')
    .send({ value: 'a'.repeat(1024 * 1024) })
    .expect(413);
  assert.equal(body.error.code, 'PAYLOAD_TOO_LARGE');
});

test('configuration rejects missing database settings and invalid ports', () => {
  assert.throws(() => loadConfig({}), /MONGODB_URI/);
  assert.throws(() => loadConfig({ PORT: 'bad' }), /PORT/);
  assert.throws(
    () => loadConfig({ CLIENT_ORIGIN: 'https://example.com/path' }),
    /CLIENT_ORIGIN/,
  );
});

test('security headers tighten CSP, frameguard, HSTS and Permissions-Policy', async () => {
  const prodApp = createApp({
    nodeEnv: 'production',
    clientOrigin: 'https://app.example.com',
  });
  const { headers } = await request(prodApp).get('/api/health').expect(200);
  const csp = headers['content-security-policy'];
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.match(csp, /font-src 'self' data:/);
  assert.match(csp, /connect-src 'self'/);
  assert.doesNotMatch(csp, /https:/);
  assert.match(csp, /upgrade-insecure-requests/);
  assert.equal(headers['x-frame-options'], 'DENY');
  assert.equal(
    headers['permissions-policy'],
    'camera=(), microphone=(), geolocation=()',
  );
  assert.match(headers['strict-transport-security'], /max-age=31536000/);

  const testRes = await request(app).get('/api/health').expect(200);
  assert.equal(testRes.headers['strict-transport-security'], undefined);
  assert.doesNotMatch(
    testRes.headers['content-security-policy'],
    /upgrade-insecure-requests/,
  );
});

test('readiness endpoint returns 503 when database is disconnected', async () => {
  const res = await request(app).get('/api/health/ready').expect(503);
  assert.equal(res.body.success, false);
  assert.equal(res.body.error.code, 'DATABASE_UNAVAILABLE');
  assert.equal(res.body.data.database, 'disconnected');
});

test('configuration validates TRUST_PROXY, SERVE_CLIENT and keeps TEST_AUTH_RATE_LIMIT_MAX test-only', () => {
  const baseEnv = {
    MONGODB_URI: 'mongodb://127.0.0.1:27017/cloudledger',
    JWT_SECRET: 'a'.repeat(64),
    CSRF_SECRET: 'b'.repeat(64),
  };
  assert.throws(
    () => loadConfig({ ...baseEnv, TRUST_PROXY: 'true' }),
    /TRUST_PROXY/,
  );
  assert.throws(
    () => loadConfig({ ...baseEnv, TRUST_PROXY: '9' }),
    /TRUST_PROXY/,
  );
  assert.equal(loadConfig({ ...baseEnv, TRUST_PROXY: '1' }).trustProxy, 1);
  assert.throws(
    () => loadConfig({ ...baseEnv, SERVE_CLIENT: 'yes' }),
    /SERVE_CLIENT/,
  );
  const prodConfig = loadConfig({
    ...baseEnv,
    NODE_ENV: 'production',
    CLIENT_ORIGIN: 'https://app.example.com',
    TEST_AUTH_RATE_LIMIT_MAX: '9999',
  });
  assert.equal(prodConfig.authGeneralRateLimitMax, undefined);
  const testConfig = loadConfig({
    ...baseEnv,
    NODE_ENV: 'test',
    TEST_AUTH_RATE_LIMIT_MAX: '500',
  });
  assert.equal(testConfig.authGeneralRateLimitMax, 500);
});

test('same-origin serveClient falls back to SPA index while keeping unknown /api routes JSON 404', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const path = await import('node:path');
  const dir = mkdtempSync(path.join(tmpdir(), 'cloudledger-spa-'));
  try {
    writeFileSync(
      path.join(dir, 'index.html'),
      '<!doctype html><html><body>CloudLedger SPA</body></html>',
    );
    const spaApp = createApp({
      nodeEnv: 'test',
      serveClient: true,
      clientDistDir: dir,
    });
    const spaRes = await request(spaApp).get('/dashboard').expect(200);
    assert.match(spaRes.text, /CloudLedger SPA/);
    const apiRes = await request(spaApp).get('/api/does-not-exist').expect(404);
    assert.equal(apiRes.body.success, false);
    assert.equal(apiRes.body.error.code, 'NOT_FOUND');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
