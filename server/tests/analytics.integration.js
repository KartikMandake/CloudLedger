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
import { analyticsSchema } from '../src/validators/analytics.validator.js';
import { getAnalytics } from '../src/services/analytics/analytics.service.js';
import { enumerateDays } from '../src/utils/analytics-dates.js';

const origin = 'http://localhost:5173';
const config = {
  nodeEnv: 'test',
  clientOrigin: origin,
  jwtSecret: randomBytes(32).toString('hex'),
  csrfSecret: randomBytes(32).toString('hex'),
};
const app = createApp(config);
const range = 'preset=custom&from=2024-02-10&to=2024-02-12';
let database, alice, bob, primary, azure, archived, foreign, workspaceId;
async function member(email) {
  const agent = request.agent(app),
    csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken;
  const response = await agent
    .post('/api/auth/register')
    .set('Origin', origin)
    .set('X-CSRF-Token', csrf)
    .send({
      displayName: 'Analytics member',
      workspaceName: 'Analytics fixture',
      email,
      password: 'independent analytics test passphrase',
    })
    .expect(201);
  return { agent, workspaceId: response.body.data.workspace.id };
}
async function account(
  name,
  provider = 'AWS',
  status = 'READY',
  workspace = workspaceId,
) {
  return CloudAccount.create({
    workspaceId: workspace,
    accountName: name,
    provider,
    sourceType: 'CSV',
    status,
  });
}
function row(
  account,
  date,
  amount,
  service = 'EC2',
  tags = { project: 'atlas', team: 'platform', environment: 'production' },
  region = 'us-east-1',
  suffix = '',
) {
  return {
    workspaceId: account.workspaceId,
    cloudAccountId: account._id,
    date: new Date(`${date}T00:00:00Z`),
    service,
    region,
    resourceId: `resource-${date}-${service}-${suffix}`,
    sourceKey: `${date}-${service}-${suffix}`,
    costAmountMinor: amount,
    currency: 'USD',
    sourceType: 'CSV',
    tags,
  };
}
async function get(purpose, extra = '') {
  return alice.agent
    .get(`/api/analytics/${purpose}?${range}${extra ? `&${extra}` : ''}`)
    .expect(200);
}
before(async () => {
  database = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await connectDatabase(database.getUri('cloudledger_analytics'));
  await Promise.all([
    User.init(),
    Workspace.init(),
    AuthSession.init(),
    CloudAccount.init(),
    CostRecord.init(),
  ]);
  alice = await member('analytics-alice@example.com');
  bob = await member('analytics-bob@example.com');
  workspaceId = (await Workspace.findById(alice.workspaceId))._id;
  primary = await account('AWS fixture');
  azure = await account('Azure fixture', 'AZURE');
  archived = await account('Archived history', 'GCP', 'ARCHIVED');
  foreign = await account('Other workspace', 'AWS', 'READY', bob.workspaceId);
  // Independently calculated fixture: current = 101 + 399 + 500 + 400 + 100 = 1500 cents.
  // Previous adjacent 3-day period = 200 + 300 + 500 = 1000 cents. Current day 11 is observed zero.
  await CostRecord.insertMany([
    row(primary, '2024-02-07', 200),
    row(primary, '2024-02-08', 300),
    row(primary, '2024-02-09', 500),
    row(primary, '2024-02-10', 101),
    row(primary, '2024-02-10', 399, 'S3', {}),
    row(primary, '2024-02-11', 0),
    row(primary, '2024-02-12', 500),
    row(
      azure,
      '2024-02-12',
      400,
      'Virtual Machines',
      { project: 'atlas', team: 'data', environment: 'staging' },
      'eastus',
    ),
    row(archived, '2024-02-12', 100, 'BigQuery', {}, 'us-central1'),
    row(foreign, '2024-02-10', 999999),
    row(primary, '2024-02-13', 99999),
    row(primary, '2024-02-06', 99999),
  ]);
});
after(async () => {
  await disconnectDatabase();
  await database?.stop();
});

test('summary exact cents, equivalent periods, zero day, highest day and UTC boundaries', async () => {
  const { body } = await get('summary'),
    s = body.data.summary;
  assert.equal(s.totalAmountMinor, 1500);
  assert.equal(s.previousAmountMinor, 1000);
  assert.equal(s.absoluteChangeMinor, 500);
  assert.equal(s.percentageChangeBps, 5000);
  assert.equal(s.averageDailyAmountMinor, 500);
  assert.equal(s.availableBillingDays, 3);
  assert.equal(s.uniqueServices, 4);
  assert.equal(s.recordCount, 6);
  assert.deepEqual(s.highestDay, { date: '2024-02-12', amountMinor: 1000 });
  assert.equal(s.previousAvailableBillingDays, 3);
  assert.deepEqual(body.data.meta.previousRange, {
    from: '2024-02-07',
    to: '2024-02-09',
    days: 3,
  });
});
test('all seven breakdown dimensions reconcile including Top-N Other and Unallocated', async () => {
  const { body } = await get('explorer', 'topN=1&limit=1');
  for (const breakdown of Object.values(body.data.breakdowns)) {
    assert.equal(breakdown.totalAmountMinor, 1500);
    assert.equal(
      breakdown.items.reduce((sum, r) => sum + r.amountMinor, 0),
      1500,
    );
    assert.ok(breakdown.table.items.length <= 1);
  }
  assert.deepEqual(
    body.data.breakdowns.provider.items.map((r) => r.amountMinor),
    [1000, 500],
  );
  const project = (await get('breakdown', 'groupBy=project')).body.data
    .breakdowns.project;
  assert.equal(
    project.items.find((r) => r.label === 'Unallocated').amountMinor,
    499,
  );
});
test('provider, account, region, service, tags and combined filters scope all facets consistently', async () => {
  for (const [filter, expected] of [
    ['provider=AWS', 1000],
    ['provider=AZURE', 400],
    ['region=eastus', 400],
    ['service=S3', 399],
    ['project=atlas', 1001],
    ['team=data', 400],
    ['environment=production', 601],
    ['projectMissing=true', 499],
    [
      `cloudAccountId=${primary.id}&service=EC2&region=us-east-1&project=atlas&team=platform&environment=production`,
      601,
    ],
  ]) {
    const { body } = await get('explorer', filter);
    assert.equal(body.data.summary.totalAmountMinor, expected, filter);
    for (const breakdown of Object.values(body.data.breakdowns))
      assert.equal(breakdown.totalAmountMinor, expected, filter);
  }
});
test('archived historical expenditure included by default and explicitly excludable', async () => {
  assert.equal((await get('summary')).body.data.summary.totalAmountMinor, 1500);
  assert.equal(
    (await get('summary', 'excludeArchived=true')).body.data.summary
      .totalAmountMinor,
    1400,
  );
});
test('daily, Monday-weekly and calendar-monthly trends are ordered with exact cumulative amounts', async () => {
  const daily = (await get('trends')).body.data.trends;
  assert.deepEqual(
    daily.points.map((p) => p.amountMinor),
    [500, 0, 1000],
  );
  assert.deepEqual(
    daily.points.map((p) => p.cumulativeAmountMinor),
    [500, 500, 1500],
  );
  assert.equal(daily.days[1].observed, true);
  assert.equal(daily.days[1].amountMinor, 0);
  const week = (await get('trends', 'granularity=weekly&trendGroupBy=service'))
    .body.data.trends;
  assert.deepEqual(
    week.points.map((p) => [p.date, p.amountMinor]),
    [
      ['2024-02-05', 500],
      ['2024-02-12', 1000],
    ],
  );
  const month = (await get('trends', 'granularity=monthly')).body.data.trends;
  assert.deepEqual(
    month.points.map((p) => [p.date, p.amountMinor]),
    [['2024-02-01', 1500]],
  );
});
test('missing dates are null gaps and observed zero costs remain zero', async () => {
  const response = await alice.agent
    .get('/api/analytics/explorer?preset=custom&from=2024-02-10&to=2024-02-14')
    .expect(200);
  assert.equal(response.body.data.summary.missingBillingDays, 1);
  const days = response.body.data.heatmap.days;
  assert.equal(days[1].amountMinor, 0);
  assert.equal(days.at(-1).observed, false);
  assert.equal(days.at(-1).amountMinor, null);
  assert.equal(
    response.body.data.trends.points.at(-1).cumulativeAmountMinor,
    null,
  );
});
test('provider and service variance waterfalls reconcile independently to 1500 cents', async () => {
  const { body } = await get('comparison', 'topN=1');
  for (const c of Object.values(body.data.comparison)) {
    assert.equal(c.reconciles, true);
    assert.equal(c.previousAmountMinor, 1000);
    assert.equal(c.netChangeMinor, 500);
    assert.equal(c.waterfall.at(-2).toAmountMinor, 1500);
    assert.equal(c.waterfall.at(-1).amountMinor, 1500);
  }
});
test('empty datasets return unavailable totals and forecasts, and previous zero has null percent change', async () => {
  const empty = (await get('explorer', 'service=Unknown')).body.data;
  assert.equal(empty.summary.totalAmountMinor, null);
  assert.equal(empty.summary.percentageChangeBps, null);
  assert.equal(empty.comparison.service.available, false);
  const zero = await account('Zero previous');
  await CostRecord.insertMany([
    row(zero, '2024-02-09', 0),
    row(zero, '2024-02-10', 1),
  ]);
  const zeroSummary = (await get('summary', `cloudAccountId=${zero.id}`)).body
    .data.summary;
  assert.equal(zeroSummary.previousAmountMinor, 0);
  assert.equal(zeroSummary.percentageChangeBps, null);
  assert.equal(zeroSummary.absoluteChangeMinor, 1);
  const f = await alice.agent
    .get(`/api/analytics/forecast?cloudAccountId=${primary.id}`)
    .expect(200);
  assert.equal(f.body.data.forecast.available, false);
  assert.equal(f.body.data.forecast.forecastAmountMinor, null);
});
test('authentication and workspace isolation apply to every analytics endpoint and foreign account selectors', async () => {
  for (const purpose of [
    'explorer',
    'summary',
    'trends',
    'breakdown',
    'comparison',
    'forecast',
    'heatmap',
    'export',
  ]) {
    await request(app).get(`/api/analytics/${purpose}`).expect(401);
    await alice.agent
      .get(`/api/analytics/${purpose}?cloudAccountId=${foreign.id}`)
      .expect(404);
  }
  const other = await bob.agent
    .get(`/api/analytics/summary?${range}`)
    .expect(200);
  assert.equal(other.body.data.summary.totalAmountMinor, 999999);
  await alice.agent
    .get(`/api/analytics/summary?${range}&workspaceId=${bob.workspaceId}`)
    .expect(400);
});
test('invalid dates, query injection, unknown keys, excessive limits and category values are rejected', async () => {
  for (const query of [
    'preset=custom&from=2024-02-30&to=2024-03-01',
    'preset=custom&from=2020-01-01&to=2024-03-01',
    'granularity=hourly',
    'groupBy=password',
    'provider=OTHER',
    'limit=101',
    'topN=21',
    'page=101',
    'provider[$ne]=AWS',
    'cloudAccountId=invalid',
  ])
    await alice.agent.get(`/api/analytics/summary?${query}`).expect(400);
});
test('filtered CSV exports preserve cents, omit internal identifiers, and neutralize spreadsheet formulas', async () => {
  const target = await account('=HYPERLINK("example")');
  await CostRecord.create(
    row(target, '2024-02-10', 101, '=SUM(1)', {
      project: '@unsafe',
      team: '+unsafe',
      environment: '-unsafe',
    }),
  );
  const csv = await get('export', `cloudAccountId=${target.id}&kind=records`);
  assert.match(csv.headers['content-type'], /text\/csv/);
  assert.match(csv.headers['content-disposition'], /attachment/);
  assert.match(csv.text, /'=SUM\(1\)/);
  assert.match(csv.text, /'@unsafe/);
  assert.match(csv.text, /'\+unsafe/);
  assert.match(csv.text, /'-unsafe/);
  assert.match(csv.text, /"101","1.01","USD"/);
  assert.ok(!csv.text.includes(target.id));
  assert.ok(!csv.text.includes(String(workspaceId)));
  const breakdown = await get(
    'export',
    `cloudAccountId=${target.id}&groupBy=account`,
  );
  assert.match(breakdown.text, /'=HYPERLINK/);
});
test('record export rejects more than 5000 rows rather than silently truncating', async () => {
  const target = await account('Large export');
  await CostRecord.insertMany(
    Array.from({ length: 5001 }, (_, i) =>
      row(target, '2024-02-10', 1, 'EC2', {}, 'us-east-1', String(i)),
    ),
  );
  const response = await alice.agent
    .get(
      `/api/analytics/export?${range}&cloudAccountId=${target.id}&kind=records`,
    )
    .expect(422);
  assert.equal(response.body.error.code, 'EXPORT_LIMIT');
});
test('forecast aggregation persists and scopes covered UTC observations without double counting current day', async () => {
  const target = await account('Covered forecast');
  const records = enumerateDays(
    new Date('2024-02-01Z'),
    new Date('2024-02-10Z'),
  ).map((date) => row(target, date, date === '2024-02-10' ? 25 : 100));
  await CostRecord.insertMany(records);
  const data = await getAnalytics(
    workspaceId,
    analyticsSchema.parse({ cloudAccountId: target.id }),
    'forecast',
    new Date('2024-02-10T12:00:00Z'),
  );
  assert.equal(data.forecast.forecastAmountMinor, 2900);
  assert.equal(data.forecast.observedMonthToDateAmountMinor, 925);
  assert.equal(
    await CostRecord.countDocuments({ cloudAccountId: target.id }),
    10,
  );
  const summary = await getAnalytics(
    workspaceId,
    analyticsSchema.parse({
      cloudAccountId: target.id,
      preset: 'currentMonth',
    }),
    'summary',
    new Date('2024-02-10T12:00:00Z'),
  );
  assert.equal(summary.summary.monthToDateAmountMinor, 925);
});
test('analytics rate limit is per authenticated user and returns standardized 429', async () => {
  const limited = createApp({ ...config, analyticsRateLimitMax: 1 });
  const cookies = (await alice.agent.get('/api/auth/me')).request.cookies;
  await request(limited)
    .get('/api/analytics/summary')
    .set('Cookie', cookies)
    .expect(200);
  const response = await request(limited)
    .get('/api/analytics/summary')
    .set('Cookie', cookies)
    .expect(429);
  assert.equal(response.body.error.code, 'RATE_LIMITED');
});
