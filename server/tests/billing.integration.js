import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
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
import { synchronize } from '../src/services/synchronization.service.js';
import { demoAdapter } from '../src/services/providers/demo.adapter.js';
import { synchronizeEligibleDemoAccounts } from '../src/jobs/demo-sync.job.js';
import { utcToday } from '../src/utils/billing.js';

const origin = 'http://localhost:5173';
const config = {
  nodeEnv: 'test',
  clientOrigin: origin,
  jwtSecret: randomBytes(32).toString('hex'),
  csrfSecret: randomBytes(32).toString('hex'),
  billingRateLimitMax: 200,
};
const app = createApp(config);
let database, alice, bob, workspaceId, csvId, demoId;
const header =
  'date,provider,service,region,resourceId,cost,currency,project,environment,team';
const line = `${utcToday()},AWS,EC2,us-east-1,csv-01,0.10,USD,atlas,production,platform`;
const upload = (text, id = csvId) => ({
  cloudAccountId: id,
  filename: 'billing.csv',
  contentType: 'text/csv',
  csvText: text,
});
async function mutate(agent, path, body = {}, method = 'post') {
  const token = (await agent.get('/api/auth/csrf').expect(200)).body.data
    .csrfToken;
  return agent[method](path)
    .set('Origin', origin)
    .set('X-CSRF-Token', token)
    .send(body);
}
async function member(email) {
  const agent = request.agent(app);
  const result = await mutate(agent, '/api/auth/register', {
    displayName: 'Billing Member',
    workspaceName: 'Billing Workspace',
    email,
    password: 'test-only billing passphrase',
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return { agent, id: result.body.data.workspace.id };
}
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(database.getUri('cloudledger_billing'));
  await Promise.all([
    User.init(),
    Workspace.init(),
    AuthSession.init(),
    CloudAccount.init(),
    CostRecord.init(),
    SyncLog.init(),
  ]);
  alice = await member('billing-alice@example.com');
  bob = await member('billing-bob@example.com');
  workspaceId = (await Workspace.findById(alice.id))._id;
});
after(async () => {
  await disconnectDatabase();
  await database?.stop();
});

test('cloud account creation, retrieval, metadata update and field validation', async () => {
  const created = await mutate(alice.agent, '/api/cloud-accounts', {
    accountName: 'AWS CSV Source',
    provider: 'AWS',
    sourceType: 'CSV',
  });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  csvId = created.body.data.account.id;
  assert.equal(created.body.data.account.monthlyCostAmountMinor, 0);
  assert.equal(created.body.data.account.syncLock, undefined);
  await alice.agent.get(`/api/cloud-accounts/${csvId}`).expect(200);
  assert.equal(
    (
      await mutate(
        alice.agent,
        `/api/cloud-accounts/${csvId}`,
        { accountName: 'Billing CSV' },
        'patch',
      )
    ).status,
    200,
  );
  for (const data of [
    { provider: 'OTHER', sourceType: 'CSV' },
    { provider: 'AWS', sourceType: 'LIVE' },
    { provider: 'AWS', sourceType: 'CSV', workspaceId: bob.id },
  ])
    assert.equal(
      (
        await mutate(alice.agent, '/api/cloud-accounts', {
          accountName: 'Invalid',
          ...data,
        })
      ).status,
      400,
    );
  assert.equal(
    (
      await mutate(
        alice.agent,
        `/api/cloud-accounts/${csvId}`,
        { provider: 'GCP' },
        'patch',
      )
    ).status,
    400,
  );
});

test('all billing reads require authentication and writes require CSRF', async () => {
  for (const path of [
    '/api/cloud-accounts',
    '/api/billing/records',
    '/api/sync-logs',
    '/api/billing/import/template',
  ])
    await request(app).get(path).expect(401);
  await alice.agent
    .post('/api/demo/initialize')
    .set('Origin', origin)
    .send({})
    .expect(403);
});

test('cross-workspace access fails for accounts, imports, records and sync history', async () => {
  await bob.agent.get(`/api/cloud-accounts/${csvId}`).expect(404);
  await bob.agent.get(`/api/cloud-accounts/${csvId}/sync-logs`).expect(404);
  await bob.agent
    .get(`/api/billing/records?cloudAccountId=${csvId}`)
    .expect(404);
  for (const suffix of ['sync', 'archive'])
    assert.equal(
      (await mutate(bob.agent, `/api/cloud-accounts/${csvId}/${suffix}`))
        .status,
      404,
    );
  assert.equal(
    (
      await mutate(
        bob.agent,
        '/api/billing/import/preview',
        upload(`${header}\n${line}`),
      )
    ).status,
    404,
  );
  assert.equal(
    (
      await mutate(
        bob.agent,
        '/api/billing/import/confirm',
        upload(`${header}\n${line}`),
      )
    ).status,
    404,
  );
  assert.equal(
    (await bob.agent.get('/api/cloud-accounts').expect(200)).body.data
      .pagination.total,
    0,
  );
});

test('explicit demo initialization creates 3 sources and 2520 daily records', async () => {
  const response = await mutate(alice.agent, '/api/demo/initialize');
  assert.equal(response.status, 200, JSON.stringify(response.body));
  assert.equal(response.body.data.complete, true);
  assert.equal(response.body.data.recordsInserted, 2520);
  assert.equal(await CostRecord.countDocuments({ workspaceId }), 2520);
  assert.equal(
    await CloudAccount.countDocuments({ workspaceId, sourceType: 'DEMO' }),
    3,
  );
  demoId = (
    await CloudAccount.findOne({
      workspaceId,
      provider: 'AWS',
      sourceType: 'DEMO',
    })
  ).id;
  const account = (
    await alice.agent.get(`/api/cloud-accounts/${demoId}`).expect(200)
  ).body.data.account;
  const start = new Date(utcToday().slice(0, 7) + '-01T00:00:00.000Z');
  const actual = await CostRecord.find({
    workspaceId,
    cloudAccountId: demoId,
    date: { $gte: start },
  });
  assert.equal(
    account.monthlyCostAmountMinor,
    actual.reduce((sum, row) => sum + row.costAmountMinor, 0),
  );
  assert.ok(account.lastSyncAt);
});

test('repeated demo initialization and synchronization insert no duplicates', async () => {
  const initialized = await mutate(alice.agent, '/api/demo/initialize');
  assert.equal(initialized.body.data.recordsInserted, 0);
  const result = await mutate(
    alice.agent,
    `/api/cloud-accounts/${demoId}/sync`,
  );
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.equal(result.body.data.log.recordsInserted, 0);
  assert.equal(result.body.data.log.recordsSkipped, 1080);
  assert.equal(await CostRecord.countDocuments({ workspaceId }), 2520);
});

test('valid CSV preview and confirmation normalize exact cents and skip duplicates', async () => {
  const data = upload(
    `${header}\n${line}\n${line}\n${line.replace('csv-01,0.10', 'csv-02,0.20')}`,
  );
  const preview = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    data,
  );
  assert.equal(preview.status, 200, JSON.stringify(preview.body));
  assert.equal(preview.body.data.canConfirm, true);
  assert.equal(preview.body.data.summary.recordsToInsert, 2);
  assert.equal(preview.body.data.summary.duplicatesInFile, 1);
  assert.equal(await CostRecord.countDocuments({ cloudAccountId: csvId }), 0);
  const confirmed = await mutate(
    alice.agent,
    '/api/billing/import/confirm',
    data,
  );
  assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
  assert.equal(confirmed.body.data.log.recordsInserted, 2);
  assert.equal(confirmed.body.data.log.recordsSkipped, 1);
  const repeated = await mutate(
    alice.agent,
    '/api/billing/import/confirm',
    data,
  );
  assert.equal(repeated.body.data.log.recordsInserted, 0);
  assert.equal(repeated.body.data.log.recordsSkipped, 3);
  const records = (
    await alice.agent
      .get(`/api/billing/records?cloudAccountId=${csvId}`)
      .expect(200)
  ).body.data;
  assert.equal(records.totalCostAmountMinor, 30);
  assert.equal(records.items.length, 2);
  assert.ok(
    records.items.every((record) => !Object.hasOwn(record, 'workspaceId')),
  );
});

test('invalid rows reject the entire import and confirmation revalidates changed contents', async () => {
  const valid = upload(`${header}\n${line.replace('csv-01', 'csv-new')}`);
  assert.equal(
    (await mutate(alice.agent, '/api/billing/import/preview', valid)).body.data
      .canConfirm,
    true,
  );
  const invalid = upload(
    `${valid.csvText}\n2025-02-30,AZURE,VM,eastus,x,-1,EUR,p,e,t`,
  );
  const preview = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    invalid,
  );
  assert.equal(preview.body.data.canConfirm, false);
  assert.ok(
    preview.body.data.errors.some(
      (error) => error.row === 3 && error.field === 'date',
    ),
  );
  const result = await mutate(
    alice.agent,
    '/api/billing/import/confirm',
    invalid,
  );
  assert.equal(result.status, 422);
  assert.equal(await CostRecord.countDocuments({ cloudAccountId: csvId }), 2);
  const account = await CloudAccount.findById(csvId).select('+syncLock');
  assert.equal(account.status, 'ERROR');
  assert.equal(account.syncLock, null);
});

test('conflicting amounts are reported and never overwrite existing expenditure', async () => {
  const conflicting = upload(`${header}\n${line.replace('0.10', '9.99')}`);
  const preview = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    conflicting,
  );
  assert.equal(preview.body.data.summary.conflicts, 1);
  assert.equal(preview.body.data.canConfirm, false);
  assert.equal(
    (await mutate(alice.agent, '/api/billing/import/confirm', conflicting))
      .status,
    422,
  );
  assert.equal(
    (await CostRecord.find({ cloudAccountId: csvId })).reduce(
      (sum, row) => sum + row.costAmountMinor,
      0,
    ),
    30,
  );
});

test('CSV source and provider mismatches are rejected and no live sync is fabricated', async () => {
  assert.equal(
    (await mutate(alice.agent, `/api/cloud-accounts/${csvId}/sync`)).status,
    409,
  );
  assert.equal(
    (
      await mutate(
        alice.agent,
        '/api/billing/import/preview',
        upload(`${header}\n${line}`, demoId),
      )
    ).status,
    409,
  );
  const wrong = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    upload(`${header}\n${line.replace(',AWS,', ',GCP,')}`),
  );
  assert.equal(wrong.body.data.canConfirm, false);
  assert.ok(wrong.body.data.errors.some((error) => error.field === 'provider'));
});

test('oversized uploads and malformed CSV return bounded safe errors', async () => {
  const tooLarge = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    upload('x'.repeat(256 * 1024 + 1)),
  );
  assert.equal(tooLarge.status, 413);
  assert.equal(
    (
      await mutate(
        alice.agent,
        '/api/billing/import/preview',
        upload(`${header}\n"open`),
      )
    ).status,
    400,
  );
});

test('synchronization failures release the lease, retain history and sanitize sensitive errors', async () => {
  await assert.rejects(
    synchronize({
      workspaceId,
      accountId: demoId,
      adapter: {
        loadRecords: async () => {
          throw new Error('secret contents must never be logged');
        },
      },
    }),
    { code: 'SYNC_FAILED' },
  );
  const failed = await SyncLog.findOne({
    workspaceId,
    cloudAccountId: demoId,
    status: 'FAILED',
  }).sort({ startedAt: -1 });
  assert.doesNotMatch(failed.errorSummary, /secret contents/);
  assert.equal(
    (await CloudAccount.findById(demoId).select('+syncLock')).syncLock,
    null,
  );
  const recovered = await synchronize({ workspaceId, accountId: demoId });
  assert.equal(recovered.status, 'SUCCEEDED');
  assert.equal(
    await CostRecord.countDocuments({ cloudAccountId: demoId }),
    1080,
  );
});

test('database lease prevents concurrent sync and account mutation during an active job', async () => {
  let enter, release;
  const entered = new Promise((resolve) => {
    enter = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const running = synchronize({
    workspaceId,
    accountId: demoId,
    adapter: {
      loadRecords: async (account) => {
        enter();
        await gate;
        return demoAdapter.loadRecords(account);
      },
    },
  });
  await entered;
  try {
    await assert.rejects(synchronize({ workspaceId, accountId: demoId }), {
      code: 'SYNC_BUSY',
    });
    assert.equal(
      (await mutate(alice.agent, `/api/cloud-accounts/${demoId}/archive`))
        .status,
      409,
    );
    assert.equal(
      (
        await alice.agent
          .get(`/api/cloud-accounts/${demoId}/sync-logs?status=RUNNING`)
          .expect(200)
      ).body.data.pagination.total,
      1,
    );
  } finally {
    release();
    await running;
  }
});

test('expired lease fencing prevents an obsolete worker from committing after takeover', async () => {
  let enter, release;
  const entered = new Promise((resolve) => {
    enter = resolve;
  });
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  const stale = synchronize({
    workspaceId,
    accountId: demoId,
    adapter: {
      loadRecords: async (account) => {
        enter();
        await gate;
        return demoAdapter.loadRecords(account);
      },
    },
  });
  const rejected = assert.rejects(stale, { code: 'SYNC_LEASE_EXPIRED' });
  await entered;
  await CloudAccount.updateOne(
    { _id: demoId, workspaceId },
    { $set: { lockExpiresAt: new Date(Date.now() - 1) } },
  );
  try {
    assert.equal(
      (await synchronize({ workspaceId, accountId: demoId })).status,
      'SUCCEEDED',
    );
  } finally {
    release();
    await rejected;
  }
  assert.equal(
    await CostRecord.countDocuments({ cloudAccountId: demoId }),
    1080,
  );
});

test('billing and history filters enforce pagination and bounded date ranges', async () => {
  const records = await alice.agent
    .get(`/api/billing/records?provider=AWS&limit=2&page=1`)
    .expect(200);
  assert.equal(records.body.data.items.length, 2);
  assert.equal(records.body.data.pagination.limit, 2);
  assert.equal(
    (
      await alice.agent
        .get('/api/sync-logs?sourceType=DEMO&status=SUCCEEDED&limit=2')
        .expect(200)
    ).body.data.items.length,
    2,
  );
  for (const query of [
    'limit=101',
    'page=0',
    'provider=BAD',
    'from=2000-01-01&to=2025-01-01',
  ])
    await alice.agent.get(`/api/billing/records?${query}`).expect(400);
  await alice.agent.get('/api/cloud-accounts/not-an-id').expect(400);
});

test('CSV templates and provider-specific samples are authenticated, downloadable and valid', async () => {
  const template = await alice.agent
    .get('/api/billing/import/template')
    .expect(200)
    .expect('Content-Type', /text\/csv/);
  assert.match(template.headers['content-disposition'], /attachment/);
  assert.match(template.text, /"resourceId"/);
  const sample = await alice.agent
    .get('/api/billing/import/template?sample=true&provider=AWS')
    .expect(200);
  const preview = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    upload(sample.text),
  );
  assert.equal(preview.body.data.canConfirm, true);
});

test('archive preserves costs/history, rejects further writes and is idempotent', async () => {
  const before = await CostRecord.countDocuments({ cloudAccountId: demoId });
  assert.equal(
    (await mutate(alice.agent, `/api/cloud-accounts/${demoId}/archive`)).status,
    200,
  );
  assert.equal(
    (await mutate(alice.agent, `/api/cloud-accounts/${demoId}/archive`)).status,
    200,
  );
  assert.equal(
    (await mutate(alice.agent, `/api/cloud-accounts/${demoId}/sync`)).status,
    409,
  );
  await alice.agent
    .get(`/api/billing/records?cloudAccountId=${demoId}`)
    .expect(200);
  assert.equal(
    await CostRecord.countDocuments({ cloudAccountId: demoId }),
    before,
  );
  assert.ok(
    (
      await alice.agent
        .get(`/api/cloud-accounts/${demoId}/sync-logs`)
        .expect(200)
    ).body.data.pagination.total > 0,
  );
});

test('scheduled jobs only process eligible demo accounts and leave CSV/archive data alone', async () => {
  const before = (await CloudAccount.findById(csvId)).lastSyncAt;
  const result = await synchronizeEligibleDemoAccounts();
  assert.equal(result.succeeded, 2);
  assert.equal(result.failed, 0);
  assert.deepEqual((await CloudAccount.findById(csvId)).lastSyncAt, before);
  assert.equal(
    await SyncLog.countDocuments({
      syncType: 'DEMO_SCHEDULED',
      cloudAccountId: demoId,
    }),
    0,
  );
  assert.equal(
    await SyncLog.countDocuments({
      syncType: 'DEMO_SCHEDULED',
      sourceType: 'CSV',
    }),
    0,
  );
});

test('re-initialization preserves archived demo sources instead of resurrecting them', async () => {
  const result = await mutate(alice.agent, '/api/demo/initialize');
  assert.equal(result.status, 200);
  assert.equal(result.body.data.complete, false);
  assert.equal(
    result.body.data.results.find((item) => item.provider === 'AWS').status,
    'ARCHIVED',
  );
  assert.equal((await CloudAccount.findById(demoId)).status, 'ARCHIVED');
  assert.equal(
    await CloudAccount.countDocuments({ workspaceId, sourceType: 'DEMO' }),
    3,
  );
});

test('a conflicting record inserted after preview is rejected during confirmation', async () => {
  const original = upload(
    `${header}\n${line.replace('csv-01,0.10', 'csv-race,1.00')}`,
  );
  const preview = await mutate(
    alice.agent,
    '/api/billing/import/preview',
    original,
  );
  assert.equal(preview.body.data.canConfirm, true);
  const other = {
    ...original,
    csvText: original.csvText.replace('1.00,USD', '2.00,USD'),
  };
  assert.equal(
    (await mutate(alice.agent, '/api/billing/import/confirm', other)).status,
    200,
  );
  assert.equal(
    (await mutate(alice.agent, '/api/billing/import/confirm', original)).status,
    422,
  );
  assert.equal(
    (
      await CostRecord.findOne({
        cloudAccountId: csvId,
        resourceId: 'csv-race',
      })
    ).costAmountMinor,
    200,
  );
});

test('billing writes are rate-limited per authenticated user with the standard envelope', async () => {
  const limited = request.agent(
    createApp({ ...config, billingRateLimitMax: 2 }),
  );
  assert.equal(
    (
      await mutate(limited, '/api/auth/login', {
        email: 'billing-alice@example.com',
        password: 'test-only billing passphrase',
      })
    ).status,
    200,
  );
  for (let attempt = 0; attempt < 2; attempt += 1)
    assert.equal(
      (await mutate(limited, '/api/cloud-accounts', {})).status,
      400,
    );
  const result = await mutate(limited, '/api/cloud-accounts', {});
  assert.equal(result.status, 429);
  assert.equal(result.body.error.code, 'RATE_LIMITED');
  assert.ok(result.headers['retry-after']);
});

test('account, cost and sync-log persistence survives a database reconnect', async () => {
  await disconnectDatabase();
  await connectDatabase(database.getUri('cloudledger_billing'));
  assert.equal(
    await CostRecord.countDocuments({ workspaceId, sourceType: 'DEMO' }),
    2520,
  );
  assert.equal(
    await CostRecord.countDocuments({ workspaceId, cloudAccountId: csvId }),
    3,
  );
  assert.ok((await SyncLog.countDocuments({ workspaceId })) > 0);
  assert.equal((await CloudAccount.findById(demoId)).status, 'ARCHIVED');
});
