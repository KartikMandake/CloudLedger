import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseMoney,
  billingDate,
  sourceIdentity,
  safeCsvCell,
  utcToday,
} from '../src/utils/billing.js';
import {
  generateDemoRecords,
  CATALOG,
} from '../src/services/providers/demo.adapter.js';
import {
  parseBillingCsv,
  CSV_MAX_BYTES,
  CSV_MAX_ROWS,
} from '../src/services/providers/csv.adapter.js';
import { startDemoScheduler } from '../src/jobs/demo-sync.job.js';
import { usd } from '../../client/src/utils/billing.js';

const account = { provider: 'AWS' };
const header =
  'date,provider,service,region,resourceId,cost,currency,project,environment,team';
const line =
  '2025-01-20,AWS,EC2,us-east-1,r-01,0.10,USD,atlas,production,platform';
const upload = (text) => ({
  filename: 'billing.csv',
  contentType: 'text/csv',
  csvText: text,
});

test('decimal strings become exact integer cents without floating-point arithmetic', () => {
  assert.equal(parseMoney('0.10') + parseMoney('0.20'), 30);
  assert.equal(parseMoney('19.29'), 1929);
  assert.equal(parseMoney('9999999999.99'), 999999999999);
  assert.equal(usd(1929), '$19.29');
  for (const value of [
    '-1',
    '1.001',
    '1e2',
    'NaN',
    'Infinity',
    '10000000000',
    '1,000',
    '',
    '.10',
  ])
    assert.throws(() => parseMoney(value));
});

test('billing dates are strict UTC calendar days and cannot be in the future', () => {
  assert.equal(
    billingDate('2024-02-29', '2026-12-21').toISOString(),
    '2024-02-29T00:00:00.000Z',
  );
  for (const value of [
    '2025-02-29',
    '2025-13-01',
    '01/01/2025',
    '2025-01-01T01:00:00Z',
    '1999-12-31',
    '2999-01-01',
  ])
    assert.throws(() => billingDate(value, '2026-12-21'));
});

test('demo generation covers 90 UTC days and all provider services with integer amounts', () => {
  const now = new Date('2026-12-21T23:59:59Z');
  let total = 0;
  for (const provider of Object.keys(CATALOG)) {
    const records = generateDemoRecords({
      provider,
      seed: 'repeatable-test',
      now,
    });
    assert.equal(records.length, provider === 'AWS' ? 1080 : 720);
    assert.equal(
      new Set(records.map((record) => utcToday(record.date))).size,
      90,
    );
    assert.equal(utcToday(records[0].date), '2026-09-23');
    assert.equal(utcToday(records.at(-1).date), '2026-12-21');
    assert.equal(
      new Set(records.map((record) => record.sourceKey)).size,
      records.length,
    );
    assert.deepEqual(
      [...new Set(records.map((record) => record.service))].sort(),
      CATALOG[provider].services.map(([name]) => name).sort(),
    );
    assert.ok(
      records.every(
        (record) =>
          Number.isSafeInteger(record.costAmountMinor) &&
          record.costAmountMinor > 0 &&
          record.currency === 'USD' &&
          record.sourceType === 'DEMO' &&
          record.tags.project &&
          record.tags.environment &&
          record.tags.team,
      ),
    );
    total += records.length;
  }
  assert.equal(total, 2520);
});

test('seeded demo values repeat exactly and rolling windows preserve prior daily values', () => {
  const args = {
    provider: 'AWS',
    seed: 'stable-v1',
    now: new Date('2026-12-20T12:00:00Z'),
  };
  const first = generateDemoRecords(args);
  assert.deepEqual(first, generateDemoRecords(args));
  const second = generateDemoRecords({
    ...args,
    now: new Date('2026-12-21T12:00:00Z'),
  });
  const amounts = new Map(
    first.map((record) => [record.sourceKey, record.costAmountMinor]),
  );
  for (const record of second)
    if (amounts.has(record.sourceKey))
      assert.equal(record.costAmountMinor, amounts.get(record.sourceKey));
  assert.notDeepEqual(
    first,
    generateDemoRecords({ ...args, seed: 'another-seed' }),
  );
});

test('synthetic compute spikes are meaningful, repeatable and region-specific', () => {
  const records = generateDemoRecords({
    provider: 'AWS',
    seed: 'spike-test',
    now: new Date('2026-12-21T12:00:00Z'),
  });
  const compute = records.filter(
    (record) => record.service === 'EC2' && record.region === 'us-east-1',
  );
  const amounts = compute
    .map((record) => record.costAmountMinor)
    .sort((a, b) => a - b);
  assert.ok(amounts.at(-1) > amounts[Math.floor(amounts.length / 2)] * 2.5);
  assert.ok(
    new Set(
      records
        .filter((record) => record.service === 'EC2')
        .map((record) => record.costAmountMinor),
    ).size > 90,
  );
});

test('CSV normalizes rows and detects exact and conflicting in-file duplicates', () => {
  const parsed = parseBillingCsv(
    upload(`${header}\n${line}\n${line}\n`),
    account,
  );
  assert.equal(parsed.records.length, 1);
  assert.equal(parsed.duplicatesInFile, 1);
  assert.equal(parsed.records[0].costAmountMinor, 10);
  assert.equal(parsed.records[0].sourceType, 'CSV');
  assert.equal(parsed.records[0].sourceKey, sourceIdentity(parsed.records[0]));
  const conflicting = parseBillingCsv(
    upload(`${header}\n${line}\n${line.replace('0.10', '0.20')}\n`),
    account,
  );
  assert.equal(conflicting.errors[0].row, 3);
  assert.equal(conflicting.errors[0].field, 'cost');
});

test('CSV validates provider, currency, dates and monetary precision with row-specific errors', () => {
  const parsed = parseBillingCsv(
    upload(
      `${header}\n2025-02-30,GCP,Compute,us-central1,x,-1,EUR,atlas,production,data\n`,
    ),
    account,
  );
  assert.deepEqual(parsed.errors.map((error) => error.field).sort(), [
    'cost',
    'currency',
    'date',
    'provider',
  ]);
  assert.ok(parsed.errors.every((error) => error.row === 2));
  assert.equal(parsed.records.length, 0);
});

test('CSV rejects malformed syntax, missing/duplicate/unsupported columns and binary content', () => {
  for (const text of [
    `${header}\n"unclosed`,
    'date,cost\n2025-01-01,1',
    'date,date\n1,1',
    `${header},secret\n${line},x`,
    `${header}\n${line}\n` + String.fromCharCode(0),
    `${header}\nshort,row`,
  ])
    assert.throws(() => parseBillingCsv(upload(text), account));
});

test('CSV upload limits enforce file bytes, type, row count and individual record size', () => {
  assert.throws(
    () => parseBillingCsv(upload('a'.repeat(CSV_MAX_BYTES + 1)), account),
    { code: 'FILE_TOO_LARGE' },
  );
  assert.throws(
    () => parseBillingCsv({ ...upload(line), filename: 'bad.html' }, account),
    { code: 'INVALID_FILE_TYPE' },
  );
  assert.throws(
    () =>
      parseBillingCsv({ ...upload(line), contentType: 'text/html' }, account),
    { code: 'INVALID_FILE_TYPE' },
  );
  assert.throws(
    () =>
      parseBillingCsv(
        upload(
          `${header}\n${Array(CSV_MAX_ROWS + 1)
            .fill(line)
            .join('\n')}`,
        ),
        account,
      ),
    { code: 'ROW_LIMIT' },
  );
  assert.throws(
    () =>
      parseBillingCsv(
        upload(`${header}\n${line.replace('r-01', 'r'.repeat(9000))}`),
        account,
      ),
    { code: 'INVALID_CSV' },
  );
});

test('CSV supports UTF-8 BOM, quoted commas and trims identity dimensions', () => {
  const parsed = parseBillingCsv(
    upload(
      `\ufeff${header}\n2025-01-20,AWS," EC2, compute ",us-east-1,r-01,1.25,USD,atlas,production,platform`,
    ),
    account,
  );
  assert.equal(parsed.records[0].service, 'EC2, compute');
  assert.equal(parsed.records[0].costAmountMinor, 125);
});

test('CSV output escapes spreadsheet formula prefixes and quoted fields', () => {
  for (const value of ['=SUM(1,1)', '+cmd', '-cmd', '@cmd', '\t=cmd', '  =cmd'])
    assert.ok(safeCsvCell(value).startsWith('"\''));
  assert.equal(safeCsvCell('a"b'), '"a""b"');
});

test('long escaped identity dimensions remain bounded by the fixed-length source key', () => {
  const values = [
    '2025-01-20',
    'AWS',
    '"'.repeat(120),
    '\\'.repeat(64),
    '"'.repeat(200),
    '1.00',
    'USD',
    '\\'.repeat(80),
    '\\'.repeat(80),
    '\\'.repeat(80),
  ];
  const parsed = parseBillingCsv(
    upload(`${header}\n${values.map(safeCsvCell).join(',')}`),
    account,
  );
  assert.equal(parsed.errors.length, 0);
  assert.match(parsed.records[0].sourceKey, /^[a-f0-9]{64}$/);
});

test('scheduler initialization is disabled in test mode even when enabled', () => {
  assert.equal(
    startDemoScheduler({
      nodeEnv: 'test',
      demoSyncEnabled: true,
      demoSyncCron: '* * * * *',
    }),
    null,
  );
});
