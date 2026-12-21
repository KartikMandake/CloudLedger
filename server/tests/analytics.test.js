import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRange,
  bucketStart,
  enumerateDays,
} from '../src/utils/analytics-dates.js';
import {
  sumMinor,
  divideRounded,
  percentageBps,
  decimalUsd,
} from '../src/utils/analytics-money.js';
import { analyticsSchema } from '../src/validators/analytics.validator.js';
import {
  rankBreakdown,
  comparison,
  observationDays,
} from '../src/services/analytics/calculations.service.js';
import { forecastFromObservations } from '../src/services/analytics/forecast.service.js';

const now = new Date('2024-02-10T15:30:00Z');
function scope(at = now, overrides = {}) {
  return {
    now: at,
    range: resolveRange({ preset: 'currentMonth' }, at),
    accounts: [{ _id: 'account-1', accountName: 'Independent fixture' }],
    query: analyticsSchema.parse(overrides),
  };
}
function forecastFixture(at = now) {
  const s = scope(at),
    today = s.range.today;
  const start = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 20),
  );
  const rows = enumerateDays(start, today).map((date) => ({
    _id: { date: new Date(`${date}T00:00:00Z`), account: 'account-1' },
    amount: date === today.toISOString().slice(0, 10) ? 25 : 100,
    count: 1,
  }));
  return {
    s,
    result: { forecastDaily: rows, previousMonthStats: [{ amount: 3000 }] },
  };
}
test('financial utilities retain exact cents, signed changes, safe bounds and zero-baseline unavailability', () => {
  assert.equal(sumMinor([10, 20, 1]), 31);
  assert.equal(sumMinor([100, -70]), 30);
  assert.equal(divideRounded(1, 2), 1);
  assert.equal(divideRounded(-1, 2), -1);
  assert.equal(percentageBps(500, 1000), 5000);
  assert.equal(percentageBps(-500, 1000), -5000);
  assert.equal(percentageBps(1, 0), null);
  assert.equal(percentageBps(null, 100), null);
  assert.equal(decimalUsd(-101), '-1.01');
  assert.throws(
    () => sumMinor([Number.MAX_SAFE_INTEGER, 1]),
    /precision|range|amount|safe/i,
  );
});
test('inclusive UTC presets and custom ranges use adjacent equal-duration comparison periods', () => {
  const range = resolveRange({ preset: 'last7' }, now);
  assert.equal(range.from.toISOString(), '2024-02-04T00:00:00.000Z');
  assert.equal(range.to.toISOString(), '2024-02-10T00:00:00.000Z');
  assert.equal(range.previousFrom.toISOString(), '2024-01-28T00:00:00.000Z');
  assert.equal(range.previousTo.toISOString(), '2024-02-03T00:00:00.000Z');
  assert.equal(
    resolveRange({ preset: 'previousMonth' }, new Date('2024-03-10Z')).days,
    29,
  );
  assert.equal(
    bucketStart(new Date('2024-02-11Z'), 'weekly').toISOString().slice(0, 10),
    '2024-02-05',
  );
  assert.equal(
    bucketStart(new Date('2024-02-11Z'), 'monthly').toISOString().slice(0, 10),
    '2024-02-01',
  );
  for (const dates of [
    ['2024-02-30', '2024-03-01'],
    ['2024-02-11', '2024-02-10'],
    ['2020-01-01', '2024-01-01'],
    ['2024-02-10', '2024-02-11'],
  ])
    assert.throws(() =>
      resolveRange({ preset: 'custom', from: dates[0], to: dates[1] }, now),
    );
});
test('strict query validation rejects untrusted workspace, unsupported grouping and conflicting tag filters', () => {
  for (const query of [
    { workspaceId: 'foreign' },
    { granularity: 'yearly' },
    { groupBy: 'password' },
    { preset: 'custom', from: '2024-01-01' },
    { project: 'x', projectMissing: 'true' },
    { topN: 21 },
    { limit: 101 },
  ])
    assert.equal(analyticsSchema.safeParse(query).success, false);
});
test('Top-N and Other reconcile with Unallocated and table pagination independently', () => {
  const ranked = rankBreakdown(
    [
      { _id: 'EC2', amount: 101, count: 1 },
      { _id: 'S3', amount: 30, count: 1 },
      { _id: '', amount: 20, count: 1 },
    ],
    'service',
    scope(now, { topN: 1, limit: 1 }),
  );
  assert.deepEqual(
    ranked.items.map((r) => [r.label, r.amountMinor]),
    [
      ['EC2', 101],
      ['Other', 50],
    ],
  );
  assert.equal(ranked.totalAmountMinor, 151);
  assert.equal(ranked.table.pagination.total, 3);
  assert.equal(
    rankBreakdown([{ _id: '', amount: 20, count: 1 }], 'project', scope())
      .items[0].label,
    'Unallocated',
  );
});
test('waterfall reconciles exact cents with positive, negative and Other category changes', () => {
  const result = {
    selectedStats: [{ amount: 1500 }],
    previousStats: [{ amount: 1000 }],
    variance_service_current: [
      { _id: 'EC2', amount: 1400 },
      { _id: 'S3', amount: 100 },
    ],
    variance_service_previous: [
      { _id: 'EC2', amount: 500 },
      { _id: 'S3', amount: 400 },
      { _id: 'RDS', amount: 100 },
    ],
  };
  const c = comparison(result, scope(now, { topN: 1 }), 'service');
  assert.equal(c.netChangeMinor, 500);
  assert.equal(c.reconciles, true);
  assert.deepEqual(
    c.waterfall.map((r) => r.amountMinor),
    [1000, 900, -400, 1500],
  );
  assert.equal(c.largestDecreases[0].key, 'S3');
  assert.equal(comparison({}, scope(), 'service').available, false);
});
test('observed zero differs from missing day; incomplete account coverage remains explicit', () => {
  const s = scope();
  s.range = resolveRange(
    { preset: 'custom', from: '2024-02-01', to: '2024-02-03' },
    now,
  );
  const days = observationDays(
    [
      {
        _id: { date: new Date('2024-02-01Z'), account: 'account-1' },
        amount: 0,
      },
    ],
    s,
  );
  assert.equal(days[0].amountMinor, 0);
  assert.equal(days[0].observed, true);
  assert.equal(days[1].amountMinor, null);
  s.accounts.push({ _id: 'account-2' });
  assert.equal(
    observationDays(
      [
        {
          _id: { date: new Date('2024-02-01Z'), account: 'account-1' },
          amount: 0,
        },
      ],
      s,
    )[0].hasAllAccountObservations,
    false,
  );
});
test('leap February forecast uses 29 days, exact run rate and excludes partial today from model', () => {
  const { s, result } = forecastFixture(),
    f = forecastFromObservations(result, s);
  assert.equal(f.available, true);
  assert.equal(f.month.calendarDays, 29);
  assert.equal(f.completedDayMonthToDateAmountMinor, 900);
  assert.equal(f.observedMonthToDateAmountMinor, 925);
  assert.equal(f.remainingCalendarDays, 20);
  assert.equal(f.dailyRunRateAmountMinor, 100);
  assert.equal(f.estimatedRemainingAmountMinor, 2000);
  assert.equal(f.forecastAmountMinor, 2900);
  assert.equal(f.points.at(-1).projectedCumulativeAmountMinor, 2900);
  assert.equal(f.points.at(-1).actualCumulativeAmountMinor, null);
  result.forecastDaily.at(-1).amount = 999999;
  assert.equal(forecastFromObservations(result, s).forecastAmountMinor, 2900);
});
test('forecast handles non-leap February, first day, final day and UTC calendar boundaries', () => {
  for (const [date, expected, remaining] of [
    ['2023-02-10T12:00:00Z', 2800, 19],
    ['2024-02-01T00:01:00Z', 2900, 29],
    ['2024-01-31T23:59:59Z', 3100, 1],
  ]) {
    const { s, result } = forecastFixture(new Date(date));
    const f = forecastFromObservations(result, s);
    assert.equal(f.forecastAmountMinor, expected);
    assert.equal(f.remainingCalendarDays, remaining);
  }
});
test('forecast rejects missing recent or elapsed-month days and missing account coverage', () => {
  for (const missing of ['2024-02-05', '2024-02-01']) {
    const { s, result } = forecastFixture();
    result.forecastDaily = result.forecastDaily.filter(
      (r) => r._id.date.toISOString().slice(0, 10) !== missing,
    );
    const f = forecastFromObservations(result, s);
    assert.equal(f.available, false);
    assert.equal(f.forecastAmountMinor, null);
  }
  const { s, result } = forecastFixture();
  s.accounts.push({ _id: 'account-2' });
  assert.equal(forecastFromObservations(result, s).available, false);
  assert.equal(
    forecastFromObservations({ forecastDaily: [] }, scope()).available,
    false,
  );
});
test('forecast rounds only final rational cent projections rather than multiplying a rounded daily average', () => {
  const { s, result } = forecastFixture();
  result.forecastDaily.find(
    (r) => r._id.date.toISOString().slice(0, 10) === '2024-02-09',
  ).amount = 101;
  const f = forecastFromObservations(result, s);
  assert.equal(f.windowTotalAmountMinor, 701);
  assert.equal(f.dailyRunRateAmountMinor, 100);
  assert.equal(f.estimatedRemainingAmountMinor, 2003);
  assert.equal(f.forecastAmountMinor, 2904);
});
