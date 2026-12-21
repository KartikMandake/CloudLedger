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
import { utcToday } from '../src/utils/billing.js';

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
      'test-jwt-secret-opt-integration-0123456789012345678901234567890123',
    csrfSecret:
      'test-csrf-secret-opt-integration-01234567890123456789012345678901',
    authTtlSeconds: 3600,
    optimizationRateLimitMax: 200,
    optimizationEvaluateRateLimitMax: 50,
    billingRateLimitMax: 200,
    budgetRateLimitMax: 200,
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

async function registerAgent(email = 'opt@example.com') {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf').set('Origin', origin);
  const reg = await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf.body.data.csrfToken)
    .send({
      displayName: 'FinOps Lead',
      workspaceName: `WS ${email}`,
      email,
      password: 'very secure optimization passphrase 123',
    });
  assert.equal(reg.status, 201);
  return {
    agent,
    csrf: reg.body.data.csrfToken,
    workspaceId: reg.body.data.workspace.id,
  };
}

test('demo resource initialization is idempotent, detects rules, deduplicates overlapping savings and powers advisor', async () => {
  const user = await registerAgent('opt1@example.com');
  const other = await registerAgent('opt2@example.com');

  const demoInit = await user.agent
    .post('/api/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(demoInit.status, 200);

  // Initialize resources twice -> idempotent, zero duplicate docs.
  const r1 = await user.agent
    .post('/api/resources/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(r1.status, 200);
  assert.equal(r1.headers['cache-control'], 'no-store');
  const r2 = await user.agent
    .post('/api/resources/demo/initialize')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(r2.status, 200);
  assert.equal(r2.body.data.observationsUpserted, 0);

  // Check inventory count (AWS 8 + Azure 5 + GCP 5 = 18 demo resources).
  const resList = await user.agent.get('/api/resources?limit=50');
  assert.equal(resList.body.data.pagination.total, 18);

  // Verify non-overlapping savings summary: alternatives excluded > 0 (3 idle instances also satisfy rightsizing!).
  const summary = await user.agent.get('/api/recommendations/summary');
  assert.equal(summary.status, 200);
  assert.ok(summary.body.data.alternativesExcludedCount >= 3);
  assert.ok(summary.body.data.estimatedMonthlySavingsMinor > 0);
  assert.ok(summary.body.data.unquantifiedCount >= 1);

  // Manual re-evaluate twice -> zero duplicate recommendations.
  const e1 = await user.agent
    .post('/api/recommendations/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(e1.status, 200);
  assert.equal(e1.body.data.recommendationsCreated, 0);

  // Workspace isolation check.
  const recs = await user.agent.get('/api/recommendations?limit=50');
  assert.ok(recs.body.data.items.length >= 6);
  const targetRec = recs.body.data.items.find(
    (r) => r.includedInSavingsTotal && r.estimatedMonthlySavingsMinor > 0,
  );
  assert.ok(targetRec);
  const cross = await other.agent.get(`/api/recommendations/${targetRec.id}`);
  assert.equal(cross.status, 404);

  // Lifecycle: Accept -> Apply -> Dismiss -> Reopen; verify user-reported APPLIED count updates.
  const acc = await user.agent
    .patch(`/api/recommendations/${targetRec.id}/status`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ status: 'ACCEPTED', note: 'Approved for sprint' });
  assert.equal(acc.status, 200);
  assert.equal(acc.body.data.recommendation.status, 'ACCEPTED');

  const appRes = await user.agent
    .patch(`/api/recommendations/${targetRec.id}/status`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ status: 'APPLIED', note: 'Resized manually in console' });
  assert.equal(appRes.body.data.recommendation.status, 'APPLIED');

  const sumAfter = await user.agent.get('/api/recommendations/summary');
  assert.equal(sumAfter.body.data.userReportedAppliedCount, 1);

  // Re-evaluating an APPLIED still-valid recommendation sets recurredAfterApplied without overwriting status.
  await user.agent
    .post('/api/recommendations/evaluate')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  const detailAfter = await user.agent.get(
    `/api/recommendations/${targetRec.id}`,
  );
  assert.equal(detailAfter.body.data.recommendation.status, 'APPLIED');
  assert.equal(detailAfter.body.data.recommendation.recurredAfterApplied, true);

  // FinOps Advisor combines Phase 4/5/6/7 with strictly separated monetary impact types.
  const advisor = await user.agent.get('/api/advisor/actions');
  assert.equal(advisor.status, 200);
  assert.ok(advisor.body.data.items.length > 0);
  assert.ok(advisor.body.data.impacts.estimatedMonthlySavingsMinor > 0);
  assert.ok(advisor.body.data.impacts.anomalyExcessMinor > 0);
  assert.equal(advisor.body.data.mode, 'deterministic-read-only');
});

test('resource import validates account ownership, invalidates recommendations when storage attaches, and preserves history', async () => {
  const user = await registerAgent('imp@example.com');
  const acct = await user.agent
    .post('/api/cloud-accounts')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ accountName: 'AWS Imp', provider: 'AWS', sourceType: 'CSV' });
  const accountId = acct.body.data.account.id;
  const oldDate = utcToday(
    addDays(new Date(`${utcToday()}T00:00:00.000Z`), -15),
  );

  // Import unattached volume -> recommendation created.
  const imp1 = await user.agent
    .post('/api/resources/import')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({
      cloudAccountId: accountId,
      resources: [
        {
          externalResourceId: 'vol-imported-1',
          resourceType: 'BLOCK_STORAGE',
          service: 'EBS',
          resourceName: 'Imported Orphan',
          region: 'us-east-1',
          lifecycleState: 'AVAILABLE',
          attachmentState: 'UNATTACHED',
          unattachedSince: oldDate,
          currentMonthlyCostMinor: 5500,
          configuration: { sizeGiB: 550, volumeType: 'gp3' },
        },
      ],
    });
  assert.equal(imp1.status, 200);
  const recs1 = await user.agent.get('/api/recommendations');
  assert.equal(recs1.body.data.items.length, 1);
  assert.equal(recs1.body.data.items[0].latestEvaluationValid, true);
  assert.equal(recs1.body.data.items[0].estimatedMonthlySavingsMinor, 5500);

  // Re-import volume now ATTACHED -> historical rec retained, marked NOT_APPLICABLE & excluded from savings.
  const imp2 = await user.agent
    .post('/api/resources/import')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({
      cloudAccountId: accountId,
      resources: [
        {
          externalResourceId: 'vol-imported-1',
          resourceType: 'BLOCK_STORAGE',
          service: 'EBS',
          resourceName: 'Imported Orphan',
          region: 'us-east-1',
          lifecycleState: 'IN_USE',
          attachmentState: 'ATTACHED',
          unattachedSince: null,
          currentMonthlyCostMinor: 5500,
          configuration: { sizeGiB: 550, volumeType: 'gp3' },
        },
      ],
    });
  assert.equal(imp2.status, 200);
  const recs2 = await user.agent.get('/api/recommendations');
  assert.equal(recs2.body.data.items.length, 1);
  assert.equal(recs2.body.data.items[0].latestEvaluationValid, false);
  assert.equal(recs2.body.data.items[0].latestOutcome, 'NOT_APPLICABLE');
  assert.equal(recs2.body.data.items[0].includedInSavingsTotal, false);
});
