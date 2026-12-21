import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { AuthSession } from '../src/models/auth-session.model.js';

const origin = 'http://localhost:5173';
const config = {
  nodeEnv: 'test',
  clientOrigin: origin,
  jwtSecret: randomBytes(32).toString('hex'),
  csrfSecret: randomBytes(32).toString('hex'),
  authTtlSeconds: 3600,
  authRateLimitMax: 100,
};
const app = createApp(config);
const credentials = (email = 'member@example.com') => ({
  displayName: 'Test Member',
  workspaceName: 'Private Workspace',
  email,
  password: 'test-only long passphrase',
});
let database;

before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(database.getUri('cloudledger_auth_tests'));
  await Promise.all([User.init(), Workspace.init(), AuthSession.init()]);
});
after(async () => {
  await disconnectDatabase();
  await database?.stop();
});

async function csrf(agent) {
  const response = await agent.get('/api/auth/csrf').expect(200);
  return response.body.data.csrfToken;
}
async function post(agent, path, body, token) {
  const csrfToken = token || (await csrf(agent));
  return agent
    .post(`/api/auth/${path}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', csrfToken)
    .send(body);
}
async function register(email) {
  const agent = request.agent(app);
  const response = await post(agent, 'register', credentials(email));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return { agent, response };
}
const authCookie = (response) =>
  response.headers['set-cookie']
    .find((value) => value.startsWith('cloudledger-session='))
    .split(';')[0];

test('register persists a bcrypt-protected user, workspace and session without exposing secrets', async () => {
  const { agent, response } = await register('member@example.com');
  const { user, workspace } = response.body.data;
  const persisted = await User.findById(user.id).select('+passwordHash');
  assert.equal(
    await bcrypt.compare(credentials().password, persisted.passwordHash),
    true,
  );
  assert.equal(bcrypt.getRounds(persisted.passwordHash), 12);
  assert.equal(
    String((await Workspace.findById(workspace.id)).ownerId),
    user.id,
  );
  assert.equal((await User.findById(user.id)).passwordHash, undefined);
  assert.equal(persisted.toJSON().passwordHash, undefined);
  assert.equal(response.body.data.token, undefined);
  assert.equal(response.body.data.user.passwordHash, undefined);
  const cookie = response.headers['set-cookie'].find((value) =>
    value.startsWith('cloudledger-session='),
  );
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.doesNotMatch(cookie, /; Secure/);
  const me = await agent.get('/api/auth/me').expect(200);
  assert.deepEqual(me.body.data.user, user);
  assert.equal(me.headers['cache-control'], 'no-store');
});

test('duplicate email is normalized and rejected without creating orphan workspaces', async () => {
  const agent = request.agent(app);
  const count = await Workspace.countDocuments();
  const response = await post(
    agent,
    'register',
    credentials(' MEMBER@EXAMPLE.COM '),
  );
  assert.equal(response.status, 409);
  assert.equal(response.body.error.code, 'EMAIL_IN_USE');
  assert.equal(await Workspace.countDocuments(), count);
});

test('concurrent registration uses the unique email index and atomic transaction', async () => {
  const agents = [request.agent(app), request.agent(app)];
  const tokens = await Promise.all(agents.map(csrf));
  const results = await Promise.all(
    agents.map((agent, index) =>
      post(agent, 'register', credentials('race@example.com'), tokens[index]),
    ),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409]);
  const users = await User.find({ email: 'race@example.com' });
  assert.equal(users.length, 1);
  assert.equal(await Workspace.countDocuments({ ownerId: users[0]._id }), 1);
  assert.equal(await AuthSession.countDocuments({ userId: users[0]._id }), 1);
});

test('invalid registration data returns field errors and performs no writes', async () => {
  const agent = request.agent(app);
  const count = await User.countDocuments();
  const response = await post(agent, 'register', {
    ...credentials(),
    email: 'bad',
    password: 'short',
  });
  assert.equal(response.status, 400);
  assert.ok(response.body.error.fields.email);
  assert.ok(response.body.error.fields.password);
  assert.equal(await User.countDocuments(), count);
});

test('successful login sets a session and returns the current workspace', async () => {
  const agent = request.agent(app);
  const response = await post(agent, 'login', {
    email: 'MEMBER@example.com',
    password: credentials().password,
  });
  assert.equal(response.status, 200);
  const current = await agent.get('/api/workspaces/current').expect(200);
  assert.equal(current.body.data.workspace.id, response.body.data.workspace.id);
  assert.equal(response.body.data.user.passwordHash, undefined);
});

test('unknown email and wrong password return the same invalid-credentials response', async () => {
  const agent = request.agent(app);
  const wrong = await post(agent, 'login', {
    email: 'member@example.com',
    password: 'incorrect test-only password',
  });
  const unknown = await post(agent, 'login', {
    email: 'missing@example.com',
    password: credentials().password,
  });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('protected endpoints require authentication', async () => {
  await request(app).get('/api/auth/me').expect(401);
  await request(app).get('/api/workspaces/current').expect(401);
  await request(app)
    .get('/api/auth/me')
    .set('Cookie', 'cloudledger-session=invalid')
    .expect(401);
});

test('valid tokens work and expired tokens are rejected by the authentication middleware', async () => {
  const { response } = await register('expiry@example.com');
  const cookie = authCookie(response);
  await request(app).get('/api/auth/me').set('Cookie', cookie).expect(200);
  const claims = jwt.verify(cookie.split('=')[1], config.jwtSecret, {
    algorithms: ['HS256'],
  });
  const expired = jwt.sign({}, config.jwtSecret, {
    algorithm: 'HS256',
    subject: claims.sub,
    jwtid: claims.jti,
    issuer: 'cloudledger',
    audience: 'cloudledger-web',
    expiresIn: -1,
  });
  await request(app)
    .get('/api/auth/me')
    .set('Cookie', `cloudledger-session=${expired}`)
    .expect(401);
});

test('persisted session expiry is enforced immediately without waiting for MongoDB TTL cleanup', async () => {
  const { agent, response } = await register('sessionexpiry@example.com');
  await AuthSession.updateMany(
    { userId: response.body.data.user.id },
    { expiresAt: new Date(Date.now() - 1000) },
  );
  await agent.get('/api/auth/me').expect(401);
});

test('logout revokes the server session and invalidates replay of the old cookie', async () => {
  const { agent, response } = await register('logout@example.com');
  const cookie = authCookie(response);
  const result = await post(agent, 'logout', {}, response.body.data.csrfToken);
  assert.equal(result.status, 200);
  assert.match(
    result.headers['set-cookie'].join(';'),
    /Expires=Thu, 01 Jan 1970/,
  );
  await agent.get('/api/auth/me').expect(401);
  await request(app).get('/api/auth/me').set('Cookie', cookie).expect(401);
});

test('cross-workspace identifiers cannot change the current user scope', async () => {
  const alice = await register('alice@example.com');
  const bob = await register('bob@example.com');
  const foreign = bob.response.body.data.workspace.id;
  const response = await alice.agent
    .get(`/api/workspaces/current?workspaceId=${foreign}`)
    .set('X-Workspace-Id', foreign)
    .expect(200);
  assert.equal(
    response.body.data.workspace.id,
    alice.response.body.data.workspace.id,
  );
  assert.notEqual(response.body.data.workspace.id, foreign);
  await alice.agent.get(`/api/workspaces/${foreign}`).expect(404);
  // Even an inconsistent persisted relationship fails ownership authorization.
  await User.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(alice.response.body.data.user.id) },
    { $set: { workspaceId: new mongoose.Types.ObjectId(foreign) } },
  );
  await alice.agent.get('/api/workspaces/current').expect(403);
  await alice.agent.get('/api/auth/me').expect(403);
});

test('users and sessions persist across a database reconnect', async () => {
  const { agent, response } = await register('persistent@example.com');
  await disconnectDatabase();
  await connectDatabase(database.getUri('cloudledger_auth_tests'));
  const me = await agent.get('/api/auth/me').expect(200);
  assert.equal(me.body.data.user.id, response.body.data.user.id);
  assert.ok(await User.findOne({ email: 'persistent@example.com' }));
});

test('CSRF protection covers registration, login and logout, including origin checks and token rotation', async () => {
  const agent = request.agent(app);
  const token = await csrf(agent);
  await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .send(credentials())
    .expect(403);
  await agent
    .post('/api/auth/login')
    .set('Origin', origin)
    .set('X-CSRF-Token', 'wrong-token')
    .send({})
    .expect(403);
  await agent
    .post('/api/auth/login')
    .set('Origin', 'https://untrusted.example')
    .set('X-CSRF-Token', token)
    .send({})
    .expect(403);
  await agent
    .post('/api/auth/login')
    .set('X-CSRF-Token', token)
    .send({})
    .expect(403);
  const registered = await post(
    agent,
    'register',
    credentials('csrf@example.com'),
    token,
  );
  assert.equal(registered.status, 201);
  assert.notEqual(registered.body.data.csrfToken, token);
  await agent
    .post('/api/auth/logout')
    .set('Origin', origin)
    .set('X-CSRF-Token', token)
    .send({})
    .expect(403);
  await agent
    .post('/api/auth/logout')
    .set('Origin', origin)
    .send({})
    .expect(403);
  await agent.get('/api/auth/me').expect(200);
  const logout = await post(
    agent,
    'logout',
    {},
    registered.body.data.csrfToken,
  );
  assert.equal(logout.status, 200);
});

test('CSRF tokens from another browser session are rejected', async () => {
  const first = request.agent(app);
  const second = request.agent(app);
  const firstToken = await csrf(first);
  await csrf(second);
  const response = await post(second, 'login', {}, firstToken);
  assert.equal(response.status, 403);
});

test('authentication rate limits return the standard 429 envelope and Retry-After', async () => {
  const limited = request.agent(createApp({ ...config, authRateLimitMax: 2 }));
  const token = await csrf(limited);
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const response = await post(limited, 'login', {}, token);
    assert.equal(response.status, 400);
  }
  const response = await post(
    limited,
    'register',
    credentials('limited@example.com'),
    token,
  );
  assert.equal(response.status, 429);
  assert.equal(response.body.error.code, 'RATE_LIMITED');
  assert.ok(response.headers['retry-after']);
  assert.equal(await User.countDocuments({ email: 'limited@example.com' }), 0);
});

test('production CSRF cookies are Secure, HTTP-only, host-prefixed and CORS enables credentials', async () => {
  const response = await request(
    createApp({
      ...config,
      nodeEnv: 'production',
      clientOrigin: 'https://app.example.com',
    }),
  )
    .get('/api/auth/csrf')
    .set('Origin', 'https://app.example.com')
    .expect(200);
  for (const cookie of response.headers['set-cookie']) {
    assert.match(cookie, /^__Host-/);
    assert.match(cookie, /; Secure/);
    assert.match(cookie, /; HttpOnly/);
    assert.doesNotMatch(cookie, /Domain=/);
  }
  assert.equal(response.headers['access-control-allow-credentials'], 'true');
});
