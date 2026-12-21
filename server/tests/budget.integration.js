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
import { evaluateBudgets } from '../src/services/budget-evaluation.service.js';
import { currentMonthKey } from '../src/utils/budget.js';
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
  ]);
  app = createApp({
    nodeEnv: 'test',
    clientOrigin: origin,
    jwtSecret:
      'test-jwt-secret-budget-integration-0123456789012345678901234567890',
    csrfSecret:
      'test-csrf-secret-budget-integration-01234567890123456789012345678',
    authTtlSeconds: 3600,
    budgetRateLimitMax: 200,
    budgetEvaluateRateLimitMax: 50,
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
  ]);
});

async function registerAgent(email = 'budget@example.com') {
  const agent = request.agent(app);
  const csrf = await agent.get('/api/auth/csrf').set('Origin', origin);
  const token = csrf.body.data.csrfToken;
  const reg = await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .set('X-CSRF-Token', token)
    .send({
      displayName: 'FinOps Engineer',
      workspaceName: `WS ${email}`,
      email,
      password: 'very secure budget passphrase 123',
    });
  assert.equal(reg.status, 201);
  return {
    agent,
    csrf: reg.body.data.csrfToken,
    userId: reg.body.data.user.id,
    workspaceId: reg.body.data.workspace.id,
  };
}

async function seedRecord({
  workspaceId,
  cloudAccountId,
  date,
  service = 'EC2',
  region = 'us-east-1',
  costAmountMinor,
  project = 'core',
  team = 'platform',
  environment = 'prod',
  sourceType = 'CSV',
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
    sourceType,
  };
  record.sourceKey = sourceIdentity(record);
  return CostRecord.create(record);
}

test('budget CRUD, archival, workspace isolation and unauthorized account rejection', async () => {
  const a = await registerAgent('a@example.com');
  const b = await registerAgent('b@example.com');

  const acctRes = await a.agent
    .post('/api/cloud-accounts')
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({ accountName: 'AWS Main', provider: 'AWS', sourceType: 'CSV' });
  assert.equal(acctRes.status, 201);
  const accountId = acctRes.body.data.account.id;

  // Workspace B cannot create a budget scoped to Workspace A's account.
  const crossAcct = await b.agent
    .post('/api/budgets')
    .set('Origin', origin)
    .set('X-CSRF-Token', b.csrf)
    .send({
      name: 'Foreign Account Budget',
      amountMinor: 10000,
      scope: { cloudAccountId: accountId },
    });
  assert.equal(crossAcct.status, 404);

  // Provider mismatch rejected.
  const mismatch = await a.agent
    .post('/api/budgets')
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({
      name: 'Mismatch',
      amountMinor: 10000,
      scope: { provider: 'GCP', cloudAccountId: accountId },
    });
  assert.equal(mismatch.status, 400);
  assert.equal(mismatch.body.error.code, 'SCOPE_MISMATCH');

  // Create valid budget.
  const created = await a.agent
    .post('/api/budgets')
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({
      name: 'AWS Compute Monthly',
      description: 'Core EC2 spend',
      amountMinor: 20000,
      scope: { provider: 'AWS', cloudAccountId: accountId, service: 'EC2' },
    });
  assert.equal(created.status, 201);
  const budgetId = created.body.data.budget.id;
  assert.equal(created.body.data.budget.currentPeriod.status, 'NO_DATA');
  assert.deepEqual(created.body.data.budget.thresholdsBps, [5000, 8000, 10000]);
  assert.equal(created.headers['cache-control'], 'no-store');

  // Workspace B cannot read, edit or archive Workspace A's budget.
  const crossGet = await b.agent.get(`/api/budgets/${budgetId}`);
  assert.equal(crossGet.status, 404);
  const crossPatch = await b.agent
    .patch(`/api/budgets/${budgetId}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', b.csrf)
    .send({ name: 'Hacked' });
  assert.equal(crossPatch.status, 404);

  // Edit budget.
  const patched = await a.agent
    .patch(`/api/budgets/${budgetId}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({ amountMinor: 25000, name: 'AWS EC2 Updated' });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.budget.amountMinor, 25000);
  assert.equal(patched.body.data.budget.name, 'AWS EC2 Updated');

  // Archive budget (non-destructive).
  const archived = await a.agent
    .delete(`/api/budgets/${budgetId}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({});
  assert.equal(archived.status, 200);
  assert.ok(archived.body.data.budget.archivedAt);

  // Archived excluded by default, visible with includeArchived=true.
  const defaultList = await a.agent.get('/api/budgets');
  assert.equal(defaultList.body.data.items.length, 0);
  const withArchived = await a.agent.get('/api/budgets?includeArchived=true');
  assert.equal(withArchived.body.data.items.length, 1);

  // Editing an archived budget returns 409.
  const editArchived = await a.agent
    .patch(`/api/budgets/${budgetId}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', a.csrf)
    .send({ amountMinor: 30000 });
  assert.equal(editArchived.status, 409);
  assert.equal(editArchived.body.error.code, 'BUDGET_ARCHIVED');
});

test('overlapping budgets calculate accurately from CostRecord, cross multiple thresholds idempotently, and integrate with CSV import', async () => {
  const user = await registerAgent('ops@example.com');
  const acct = await user.agent
    .post('/api/cloud-accounts')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ accountName: 'AWS Import', provider: 'AWS', sourceType: 'CSV' });
  const accountId = acct.body.data.account.id;

  // Create overlapping budgets: workspace-wide ($100) and EC2-only ($50).
  const bAll = await user.agent
    .post('/api/budgets')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ name: 'Workspace Total', amountMinor: 10000, scope: {} });
  const bEc2 = await user.agent
    .post('/api/budgets')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({
      name: 'AWS EC2 Only',
      amountMinor: 5000,
      scope: { provider: 'AWS', service: 'EC2' },
    });
  assert.equal(bAll.status, 201);
  assert.equal(bEc2.status, 201);

  // Import CSV crossing 50%, 80% and 100% for EC2 ($55.00), and 50%+ for Workspace ($65.00).
  const today = utcToday();
  const csvText = [
    'date,provider,service,region,cost,currency,project,environment,team',
    `${today},AWS,EC2,us-east-1,55.00,USD,core,prod,platform`,
    `${today},AWS,S3,us-east-1,10.00,USD,core,prod,platform`,
  ].join('\n');

  const confirm = await user.agent
    .post('/api/billing/import/confirm')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({
      cloudAccountId: accountId,
      filename: 'spend.csv',
      contentType: 'text/csv',
      csvText,
    });
  assert.equal(confirm.status, 200);
  assert.equal(confirm.body.data.log.recordsInserted, 2);

  // Verify statuses & exact integer spend.
  const detailAll = await user.agent.get(
    `/api/budgets/${bAll.body.data.budget.id}`,
  );
  assert.equal(
    detailAll.body.data.budget.currentPeriod.observedAmountMinor,
    6500,
  );
  assert.equal(detailAll.body.data.budget.currentPeriod.status, 'ON_TRACK');
  assert.equal(detailAll.body.data.recentAlerts.length, 1); // 50% only

  const detailEc2 = await user.agent.get(
    `/api/budgets/${bEc2.body.data.budget.id}`,
  );
  assert.equal(
    detailEc2.body.data.budget.currentPeriod.observedAmountMinor,
    5500,
  );
  assert.equal(detailEc2.body.data.budget.currentPeriod.status, 'EXCEEDED');
  assert.equal(
    detailEc2.body.data.budget.currentPeriod.overspentAmountMinor,
    500,
  );
  assert.equal(detailEc2.body.data.recentAlerts.length, 3); // 50%, 80%, 100%

  // Concurrent evaluations MUST NOT produce duplicate alerts.
  const wsId = new mongoose.Types.ObjectId(user.workspaceId);
  await Promise.all([
    evaluateBudgets(wsId),
    evaluateBudgets(wsId),
    evaluateBudgets(wsId),
  ]);
  const alertsRes = await user.agent.get('/api/budget-alerts');
  assert.equal(alertsRes.body.data.items.length, 4);
  assert.equal(alertsRes.body.data.unreadCount, 4);

  // Raising budget limit does NOT delete historical alerts or reissue them.
  await user.agent
    .patch(`/api/budgets/${bEc2.body.data.budget.id}`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({ amountMinor: 20000 });
  const afterRaise = await user.agent.get(
    `/api/budgets/${bEc2.body.data.budget.id}`,
  );
  assert.equal(afterRaise.body.data.budget.currentPeriod.status, 'ON_TRACK');
  assert.equal(afterRaise.body.data.recentAlerts.length, 3);

  // Read single alert and read-all semantics.
  const firstAlertId = alertsRes.body.data.items[0].id;
  const readOne = await user.agent
    .patch(`/api/budget-alerts/${firstAlertId}/read`)
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(readOne.status, 200);
  assert.equal(readOne.body.data.unreadCount, 3);

  const readAll = await user.agent
    .patch('/api/budget-alerts/read-all')
    .set('Origin', origin)
    .set('X-CSRF-Token', user.csrf)
    .send({});
  assert.equal(readAll.status, 200);
  assert.equal(readAll.body.data.markedCount, 3);
  assert.equal(readAll.body.data.unreadCount, 0);
});

test('monthly rollover seals previous month snapshot without mutating historical limits', async () => {
  const user = await registerAgent('rollover@example.com');
  const wsId = new mongoose.Types.ObjectId(user.workspaceId);
  const acct = await CloudAccount.create({
    workspaceId: wsId,
    accountName: 'AWS Rollover',
    provider: 'AWS',
    sourceType: 'CSV',
    status: 'READY',
  });

  const novNow = new Date('2026-11-15T12:00:00.000Z');
  const decNow = new Date('2026-12-05T12:00:00.000Z');

  await seedRecord({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: new Date('2026-11-10T00:00:00.000Z'),
    costAmountMinor: 8500,
  });
  await seedRecord({
    workspaceId: wsId,
    cloudAccountId: acct._id,
    date: new Date('2026-12-02T00:00:00.000Z'),
    costAmountMinor: 4000,
  });

  const budget = await Budget.create({
    workspaceId: wsId,
    createdBy: new mongoose.Types.ObjectId(user.userId),
    name: 'Monthly Compute',
    amountMinor: 10000,
    currency: 'USD',
    periodType: 'monthly',
    scope: { provider: 'AWS' },
    thresholdsBps: [5000, 8000, 10000],
    startMonth: '2026-11',
  });

  // Evaluate in November: 85% of $100 -> 50% & 80% alerts.
  await evaluateBudgets(wsId, { now: novNow });
  const novPeriod = await BudgetPeriod.findOne({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: '2026-11',
  }).lean();
  assert.equal(novPeriod.amountMinor, 10000);
  assert.equal(novPeriod.observedAmountMinor, 8500);
  assert.equal(novPeriod.status, 'WARNING');
  assert.equal(novPeriod.closedAt, null);

  // User raises limit for December to $50 and evaluates in December.
  budget.amountMinor = 5000;
  await budget.save();
  await evaluateBudgets(wsId, { now: decNow });

  const sealedNov = await BudgetPeriod.findOne({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: '2026-11',
  }).lean();
  assert.equal(sealedNov.amountMinor, 10000); // historical limit preserved!
  assert.ok(sealedNov.closedAt);

  const decPeriod = await BudgetPeriod.findOne({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: '2026-12',
  }).lean();
  assert.equal(decPeriod.amountMinor, 5000);
  assert.equal(decPeriod.observedAmountMinor, 4000);
  assert.equal(decPeriod.status, 'WARNING');

  // New month rollover creates a new notification period (50% & 80% for 2026-12).
  const novAlerts = await BudgetAlert.countDocuments({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: '2026-11',
  });
  const decAlerts = await BudgetAlert.countDocuments({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: '2026-12',
  });
  assert.equal(novAlerts, 2);
  assert.equal(decAlerts, 2);
});

test('forecast risk evaluates using Phase 4 coverage rules and stays distinct from current status', async () => {
  const user = await registerAgent('forecast@example.com');
  const wsId = new mongoose.Types.ObjectId(user.workspaceId);
  const acct = await CloudAccount.create({
    workspaceId: wsId,
    accountName: 'GCP Main',
    provider: 'GCP',
    sourceType: 'CSV',
    status: 'READY',
  });

  // Cover all days of the month and last 7 complete days at $10/day.
  const today = new Date(`${utcToday()}T00:00:00.000Z`);
  const start = new Date(
    Math.min(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1),
      addDays(today, -7).getTime(),
    ),
  );
  for (let d = new Date(start); d < today; d = addDays(d, 1)) {
    await seedRecord({
      workspaceId: wsId,
      cloudAccountId: acct._id,
      date: d,
      service: 'Compute Engine',
      region: 'us-central1',
      costAmountMinor: 1000,
    });
  }

  // Monthly budget set so completed MTD is below limit (if early in month) or check exact math.
  const daysInMonth = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const limitMinor = daysInMonth * 1000 - 100; // slightly under full month run rate
  const budget = await Budget.create({
    workspaceId: wsId,
    createdBy: new mongoose.Types.ObjectId(user.userId),
    name: 'GCP Run Rate',
    amountMinor: limitMinor,
    currency: 'USD',
    periodType: 'monthly',
    scope: { provider: 'GCP' },
    thresholdsBps: [5000, 8000, 10000],
    startMonth: currentMonthKey(),
  });

  await evaluateBudgets(wsId);
  const period = await BudgetPeriod.findOne({
    workspaceId: wsId,
    budgetId: budget._id,
    periodKey: currentMonthKey(),
  }).lean();
  assert.equal(period.forecastAvailable, true);
  assert.equal(period.forecastAmountMinor, daysInMonth * 1000);
  assert.equal(period.forecastRisk, 'PROJECTED_EXCEEDED');
  assert.equal(period.forecastVarianceMinor, 100);
});
