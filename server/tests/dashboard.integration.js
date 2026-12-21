import test, { after, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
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
import { CloudResource } from '../src/models/cloud-resource.model.js';
import { ResourceUtilization } from '../src/models/resource-utilization.model.js';
import { OptimizationRecommendation } from '../src/models/optimization-recommendation.model.js';
import { addDays } from '../src/utils/analytics-dates.js';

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
    CloudResource.init(),
    ResourceUtilization.init(),
    OptimizationRecommendation.init(),
  ]);
  app = createApp({
    nodeEnv: 'test',
    clientOrigin: origin,
    jwtSecret:
      'test-jwt-secret-dash-integration-01234567890123456789012345678901',
    csrfSecret:
      'test-csrf-secret-dash-integration-012345678901234567890123456789',
    authTtlSeconds: 3600,
    dashboardRateLimitMax: 200,
    billingRateLimitMax: 200,
    budgetRateLimitMax: 200,
    optimizationRateLimitMax: 200,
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
    CloudResource.deleteMany({}),
    ResourceUtilization.deleteMany({}),
    OptimizationRecommendation.deleteMany({}),
  ]);
});

async function registerAgent(email = 'dash@example.com') {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf').set('Origin', origin);
  const reg = await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf.body.data.csrfToken)
    .send({
      displayName: 'Exec Lead',
      workspaceName: `WS ${email}`,
      email,
      password: 'very secure dashboard passphrase 123',
    });
  assert.equal(reg.status, 201);
  return {
    agent,
    csrf: reg.body.data.csrfToken,
    workspaceId: reg.body.data.workspace.id,
  };
}

test('empty workspace overview, auth protection, and idempotent sample budget onboarding', async () => {
  const unauth = await request(app).get('/api/dashboard/overview');
  assert.equal(unauth.status, 401);

  const user = await registerAgent('empty@example.com');
  const empty = await user.agent.get('/api/dashboard/overview');
  assert.equal(empty.status, 200);
  assert.equal(empty.headers['cache-control'], 'no-store');
  assert.equal(empty.body.data.workspaceSummary.isEmpty, true);
  assert.equal(empty.body.data.spendingSummary, null);

  // Sample budget requires CSRF.
  const noCsrf = await user.agent
    .post('/api/dashboard/onboarding/sample-budget')
    .set('Origin', origin)
    .send({});
  assert.equal(noCsrf.status, 403);

  // Creating sample budget twice is idempotent.
  const sb1 = await user.agent
    .post('/api/dashboard/onboarding/sample-budget')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(sb1.status, 201);
  assert.equal(sb1.body.data.created, true);

  const sb2 = await user.agent
    .post('/api/dashboard/onboarding/sample-budget')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(sb2.status, 201);
  assert.equal(sb2.body.data.created, false);
  assert.equal(sb2.body.data.budgetId, sb1.body.data.budgetId);
});

test('consolidated overview aggregates real Phase 4–7 data, isolates workspaces, and excludes stale resource savings immediately', async () => {
  const user = await registerAgent('full@example.com');
  const other = await registerAgent('isolated@example.com');

  await user.agent
    .post('/api/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  await user.agent
    .post('/api/resources/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  await user.agent
    .post('/api/dashboard/onboarding/sample-budget')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});

  const ov = await user.agent.get('/api/dashboard/overview');
  assert.equal(ov.status, 200);
  assert.equal(ov.body.data.workspaceSummary.isEmpty, false);
  assert.ok(ov.body.data.spendingSummary.totalAmountMinor > 0);
  assert.ok(ov.body.data.spendingTrend.points.length > 0);
  assert.ok(ov.body.data.providerBreakdown.items.length === 3);
  assert.ok(ov.body.data.budgetHealth.summary.activeCount === 1);
  assert.ok(ov.body.data.anomalySummary.openCount >= 1);
  const initialSavings =
    ov.body.data.optimizationSummary.estimatedMonthlySavingsMinor;
  assert.ok(initialSavings > 0);
  assert.equal(ov.body.data.optimizationSummary.staleExcludedCount, 0);
  assert.ok(ov.body.data.advisorActions.items.length > 0);
  assert.equal(ov.body.data.dataSourceSummary.containsDemo, true);

  // Workspace isolation: other workspace remains completely empty.
  const otherOv = await other.agent.get('/api/dashboard/overview');
  assert.equal(otherOv.body.data.workspaceSummary.isEmpty, true);

  // Freshness defect fix: aging one recommended resource > 7 days excludes it from
  // summary savings IMMEDIATELY even without running scheduled reevaluation.
  const sampleRec = await OptimizationRecommendation.findOne({
    workspaceId: user.workspaceId,
    includedInSavingsTotal: true,
    latestEvaluationValid: true,
    estimatedMonthlySavingsMinor: { $gt: 0 },
  }).lean();
  assert.ok(sampleRec);

  await CloudResource.updateOne(
    { _id: sampleRec.cloudResourceId },
    { $set: { observedAt: addDays(new Date(), -10) } },
  );

  const afterStale = await user.agent.get('/api/recommendations/summary');
  assert.equal(afterStale.status, 200);
  assert.ok(afterStale.body.data.staleExcludedCount >= 1);
  assert.ok(afterStale.body.data.estimatedMonthlySavingsMinor < initialSavings);

  // Advisor must agree identically with Summary on stale-excluded savings (CL9-001).
  const advisorAfterStale = await user.agent.get('/api/advisor/actions');
  assert.equal(advisorAfterStale.status, 200);
  assert.equal(
    advisorAfterStale.body.data.impacts.estimatedMonthlySavingsMinor,
    afterStale.body.data.estimatedMonthlySavingsMinor,
  );
});

test('Phase 9 hardening: concurrent sample budgets, no-store billing headers, readiness probe, date validation and active dashboard lists', async () => {
  // Readiness returns 200 when MongoDB is connected.
  const ready = await request(app).get('/api/health/ready');
  assert.equal(ready.status, 200);
  assert.equal(ready.body.data.database, 'connected');

  const user = await registerAgent('hardening@example.com');

  // Billing endpoints enforce Cache-Control: no-store (CL9-005).
  const accountsRes = await user.agent.get('/api/cloud-accounts');
  assert.equal(accountsRes.status, 200);
  assert.equal(accountsRes.headers['cache-control'], 'no-store');

  // Sample budget rejects unknown fields (CL9-009).
  const badBody = await user.agent
    .post('/api/dashboard/onboarding/sample-budget')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ amountMinor: 1 });
  assert.equal(badBody.status, 400);
  assert.equal(badBody.body.error.code, 'VALIDATION_ERROR');

  // Concurrent sample budget onboarding creates exactly 1 budget atomically (CL9-002).
  const results = await Promise.all([
    user.agent
      .post('/api/dashboard/onboarding/sample-budget')
      .set('Origin', origin)
      .set('X-CSRF-Token', user.csrf)
      .send({}),
    user.agent
      .post('/api/dashboard/onboarding/sample-budget')
      .set('Origin', origin)
      .set('X-CSRF-Token', user.csrf)
      .send({}),
    user.agent
      .post('/api/dashboard/onboarding/sample-budget')
      .set('Origin', origin)
      .set('X-CSRF-Token', user.csrf)
      .send({}),
  ]);
  for (const r of results) assert.equal(r.status, 201);
  assert.equal(
    await Budget.countDocuments({
      workspaceId: user.workspaceId,
      archivedAt: null,
    }),
    1,
  );
  assert.equal(results.filter((r) => r.body.data.created).length, 1);

  // Invalid calendar dates are rejected by anomaly and optimization validators (CL9-006).
  const badAnomDate = await user.agent
    .post('/api/anomalies/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ from: '2026-02-31', to: '2026-03-01' });
  assert.equal(badAnomDate.status, 400);

  const badOptDate = await user.agent
    .post('/api/resources/import')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({
      cloudAccountId: '0123456789abcdef01234567',
      resources: [
        {
          externalResourceId: 'vol-bad-date',
          resourceType: 'BLOCK_STORAGE',
          service: 'EBS',
          resourceName: 'Bad Date Volume',
          region: 'us-east-1',
          attachmentState: 'UNATTACHED',
          unattachedSince: '2026-02-31',
        },
      ],
    });
  assert.equal(badOptDate.status, 400);

  // Combining exact service + search does not drop service filter (CL9-008).
  const filteredAnom = await user.agent.get(
    '/api/anomalies?service=EC2&search=S3',
  );
  assert.equal(filteredAnom.status, 200);
  assert.equal(filteredAnom.body.data.items.length, 0);

  // Dashboard active anomaly & recommendation lists exclude RESOLVED/APPLIED before applying limit (CL9-007).
  await user.agent
    .post('/api/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  await user.agent
    .post('/api/resources/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  const allAnoms = await Anomaly.find({
    workspaceId: user.workspaceId,
    latestDetectionValid: true,
  })
    .sort({ excessHalfCents: -1 })
    .lean();
  assert.ok(allAnoms.length >= 6);
  // Mark top 5 by excess as RESOLVED; 6th OPEN anomaly MUST still appear in dashboard recentValid!
  await Anomaly.updateMany(
    { _id: { $in: allAnoms.slice(0, 5).map((a) => a._id) } },
    { $set: { status: 'RESOLVED' } },
  );
  const ovAfterResolve = await user.agent.get('/api/dashboard/overview');
  assert.equal(ovAfterResolve.status, 200);
  assert.equal(ovAfterResolve.body.data.anomalySummary.recentValid.length, 1);
  assert.equal(
    ovAfterResolve.body.data.anomalySummary.recentValid[0].id,
    String(allAnoms[5]._id),
  );
});
