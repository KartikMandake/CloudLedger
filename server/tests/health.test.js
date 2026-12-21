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
