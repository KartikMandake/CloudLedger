import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server-core';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { User } from '../src/models/user.model.js';
import { Workspace } from '../src/models/workspace.model.js';
import { AuthSession } from '../src/models/auth-session.model.js';
import { CloudAccount } from '../src/models/cloud-account.model.js';
import { CostRecord } from '../src/models/cost-record.model.js';
import { SyncLog } from '../src/models/sync-log.model.js';
import { Budget } from '../src/models/budget.model.js';
import { BudgetPeriod } from '../src/models/budget-period.model.js';
import { BudgetAlert } from '../src/models/budget-alert.model.js';
import { Anomaly } from '../src/models/anomaly.model.js';
import { detectAnomalies } from '../src/services/anomaly-detection.service.js';
import { addDays } from '../src/utils/analytics-dates.js';
import { sourceIdentity, utcToday } from '../src/utils/billing.js';

const origin = 'http://localhost:5173';
let replSet;
let app;

before(async () => {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(replSet.getUri());
  await Promise.all([
    User.init(),
    Workspace.init(),
    AuthSession.init(),
    CloudAccount.init(),
    CostRecord.init(),
    SyncLog.init(),
    Budget.init(),
    BudgetPeriod.init(),
    BudgetAlert.init(),
    Anomaly.init(),
  ]);
  app = createApp({
    nodeEnv: 'test',
    clientOrigin: origin,
    jwtSecret:
      'test-jwt-secret-anomaly-integration-01234567890123456789012345678',
    csrfSecret:
      'test-csrf-secret-anomaly-integration-012345678901234567890123456',
    authTtlSeconds: 3600,
    anomalyRateLimitMax: 200,
    anomalyEvaluateRateLimitMax: 50,
    billingRateLimitMax: 200,
  });
});

after(async () => {
  await disconnectDatabase();
  if (replSet) await replSet.stop();
});

beforeEach(async () => {
  await Promise.all([
    User.deleteMany({}),
    Workspace.deleteMany({}),
    AuthSession.deleteMany({}),
    CloudAccount.deleteMany({}),
    CostRecord.deleteMany({}),
    SyncLog.deleteMany({}),
    Budget.deleteMany({}),
    BudgetPeriod.deleteMany({}),
    BudgetAlert.deleteMany({}),
    Anomaly.deleteMany({}),
  ]);
});

async function registerAgent(email = 'anom@example.com') {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf').set('Origin', origin);
  const reg = await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf.body.data.csrfToken)
    .send({
      displayName: 'Anomaly Analyst',
      workspaceName: `WS ${email}`,
      email,
      password: 'very secure anomaly passphrase 123',
    });
  assert.equal(reg.status, 201);
  return {
    agent,
    csrf: reg.body.data.csrfToken,
    workspaceId: reg.body.data.workspace.id,
  };
}

async function insertCost({
  workspaceId,
  cloudAccountId,
  date,
  service = 'EC2',
  region = 'us-east-1',
  costAmountMinor,
  project = 'core',
  team = 'platform',
  environment = 'prod',
}) {
  const record = {
    workspaceId,
    cloudAccountId,
    date,
    service,
    region,
    resourceId: `res-${service}-${region}`,
    costAmountMinor,
    currency: 'USD',
    tags: { project, team, environment },
    sourceType: 'CSV',
  };
  record.sourceKey = sourceIdentity(record);
  return CostRecord.create(record);
}

test('detects canonical account-service anomaly, combines multi-region records, excludes today, and deduplicates repeat evaluations', async () => {
  const user = await registerAgent('detect@example.com');
  const other = await registerAgent('other@example.com');
  const wsId = new mongoose.Types.ObjectId(user.workspaceId);
  const acct = await CloudAccount.create({
    workspaceId: wsId,
    accountName: 'AWS Prod',
    provider: 'AWS',
    sourceType: 'CSV',
    status: 'READY',
  });

  const today = new Date(`${utcToday()}T00:00:00.000Z`);
  const spikeDate = addDays(today, -1); // yesterday (complete day)

  // Seed 20 historical days with small jitter around $20.00 across 2 regions.
  for (let offset = 21; offset >= 2; offset -= 1) {
    const d = addDays(today, -offset);
    await insertCost({
      workspaceId: wsId,
      cloudAccountId: acct._id,
      date: d,
      region: 'us-east-1',
      costAmountMinor: 1000 + (offset % 3) * 20,
    });
    await insertCost({
      workspaceId: wsId,
      cloudAccountId: acct._id,
      date: d,
      region: 'eu-west-1',
      costAmountMinor: 1000 + (offset % 2) * 30,
    });
  }
  // Spike day: $85.00 split across us-east-1 ($70) and eu-west-1 ($15) -> ONE canonical EC2 anomaly!
  await insertCost({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: spikeDate,
    region: 'us-east-1',
    costAmountMinor: 7000,
    project: 'atlas',
    team: 'infra',
  });
  await insertCost({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: spikeDate,
    region: 'eu-west-1',
    costAmountMinor: 1500,
    project: 'orion',
    team: 'platform',
  });
  // Huge spike TODAY (incomplete current day) -> MUST be excluded!
  await insertCost({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: today,
    region: 'us-east-1',
    costAmountMinor: 999999,
  });

  // Trigger manual evaluation via API twice.
  const eval1 = await user.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ from: utcToday(spikeDate), to: utcToday(today) });
  assert.equal(eval1.status, 200);
  assert.equal(eval1.body.data.anomaliesCreated, 1);
  assert.equal(eval1.body.data.skippedFutureDates, 1);
  assert.equal(eval1.headers['cache-control'], 'no-store');

  const eval2 = await user.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ from: utcToday(spikeDate), to: utcToday(spikeDate) });
  assert.equal(eval2.status, 200);
  assert.equal(eval2.body.data.anomaliesCreated, 0);

  // Verify single canonical anomaly + contribution breakdown.
  const list = await user.agent.get('/api/anomalies');
  assert.equal(list.body.data.items.length, 1);
  const anom = list.body.data.items[0];
  assert.equal(anom.date, utcToday(spikeDate));
  assert.equal(anom.actualAmountMinor, 8500);
  assert.equal(anom.service, 'EC2');
  assert.equal(anom.status, 'OPEN');

  const detail = await user.agent.get(`/api/anomalies/${anom.id}`);
  assert.equal(detail.status, 200);
  assert.equal(
    detail.body.data.anomaly.evidence.contributions.region.length,
    2,
  );

  // Cross-workspace isolation.
  const cross = await other.agent.get(`/api/anomalies/${anom.id}`);
  assert.equal(cross.status, 404);
  const crossEval = await other.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', other.csrf)
    .send({ cloudAccountId: String(acct._id) });
  assert.equal(crossEval.status, 404);

  // Summary endpoint.
  const summary = await user.agent.get('/api/anomalies/summary');
  assert.equal(summary.status, 200);
  assert.equal(summary.body.data.openCount, 1);
  assert.ok(summary.body.data.estimatedExcessMinor > 6000);

  // Lifecycle: Acknowledge -> Resolve with note -> re-eval MUST preserve RESOLVED status & originalEvidence!
  const ack = await user.agent
    .patch(`/api/anomalies/${anom.id}/status`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ status: 'ACKNOWLEDGED', note: 'Checking autoscaling logs' });
  assert.equal(ack.status, 200);
  assert.equal(ack.body.data.anomaly.status, 'ACKNOWLEDGED');
  assert.ok(ack.body.data.anomaly.acknowledgedAt);

  const resolved = await user.agent
    .patch(`/api/anomalies/${anom.id}/status`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ status: 'RESOLVED', note: 'Verified expected load test' });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.body.data.anomaly.status, 'RESOLVED');
  assert.equal(
    resolved.body.data.anomaly.resolutionNote,
    'Verified expected load test',
  );

  await detectAnomalies(wsId, {
    from: utcToday(spikeDate),
    to: utcToday(spikeDate),
    manual: true,
  });
  const after = await user.agent.get(`/api/anomalies/${anom.id}`);
  assert.equal(after.body.data.anomaly.status, 'RESOLVED');
  assert.ok(after.body.data.anomaly.originalEvidence.explanation);
});

test('demo initialization naturally detects deterministic built-in spikes via real engine', async () => {
  const user = await registerAgent('demo-anom@example.com');
  const init = await user.agent
    .post('/api/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(init.status, 200);
  assert.equal(init.body.data.complete, true);

  const list = await user.agent.get('/api/anomalies');
  assert.equal(list.status, 200);
  assert.ok(
    list.body.data.items.length >= 1,
    'Expected demo dataset spikes to trigger real statistical anomalies',
  );
  // Check filtering by severity and pagination.
  const filtered = await user.agent.get(
    '/api/anomalies?severity=HIGH&limit=10',
  );
  assert.equal(filtered.status, 200);
  for (const row of filtered.body.data.items) {
    assert.equal(row.severity, 'HIGH');
  }
});

test('historical backfill reevaluates later dates and preserves originalEvidence when anomaly becomes normal', async () => {
  const user = await registerAgent('backfill@example.com');
  const wsId = new mongoose.Types.ObjectId(user.workspaceId);
  const acct = await CloudAccount.create({
    workspaceId: wsId,
    accountName: 'Azure CSV',
    provider: 'AZURE',
    sourceType: 'CSV',
    status: 'READY',
  });
  const today = new Date(`${utcToday()}T00:00:00.000Z`);
  const spikeDate = addDays(today, -1);

  // Initially 14 days at $20.00 -> spike at $80.00 is anomalous.
  for (let offset = 15; offset >= 2; offset -= 1) {
    await insertCost({
      workspaceId: wsId,
      cloudAccountId: acct._id,
      date: addDays(today, -offset),
      service: 'Virtual Machines',
      region: 'eastus',
      costAmountMinor: 2000,
    });
  }
  await insertCost({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: spikeDate,
    service: 'Virtual Machines',
    region: 'eastus',
    costAmountMinor: 8000,
  });

  await detectAnomalies(wsId, {
    from: utcToday(spikeDate),
    to: utcToday(spikeDate),
    manual: true,
  });
  const first = await Anomaly.findOne({ workspaceId: wsId }).lean();
  assert.ok(first);
  assert.equal(first.latestDetectionValid, true);
  const originalExplanation = first.originalEvidence.explanation;

  // Backfill 14 earlier days with $80.00 -> wait, median of 28 days (14x$20, 14x$80) = $50 -> +60% and MAD=$30 -> z=0.6745*30/30=0.67 < 3.5 -> NORMAL!
  for (let offset = 29; offset >= 16; offset -= 1) {
    await insertCost({
      workspaceId: wsId,
      cloudAccountId: acct._id,
      date: addDays(today, -offset),
      service: 'Virtual Machines',
      region: 'eastus',
      costAmountMinor: 8000,
    });
  }

  const reeval = await detectAnomalies(wsId, {
    from: utcToday(spikeDate),
    to: utcToday(spikeDate),
    manual: true,
  });
  assert.equal(reeval.anomaliesInvalidated, 1);

  const revised = await Anomaly.findOne({ workspaceId: wsId }).lean();
  assert.equal(revised.latestDetectionValid, false);
  assert.equal(revised.latestOutcome, 'NORMAL');
  assert.equal(revised.originalEvidence.explanation, originalExplanation);
});

test('strict validation rejects unknown fields, CSRF missing, and invalid IDs', async () => {
  const user = await registerAgent('sec@example.com');
  const badId = await user.agent.get('/api/anomalies/not-an-id');
  assert.equal(badId.status, 400);
  const noCsrf = await user.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .send({});
  assert.equal(noCsrf.status, 403);
  const unknown = await user.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ workspaceId: user.workspaceId });
  assert.equal(unknown.status, 400);
});
