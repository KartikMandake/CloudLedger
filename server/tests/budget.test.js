import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyBudgetStatus,
  computeBudgetMetrics,
  elapsedCalendarDaysForPeriod,
  formatAlertMessage,
  isValidMonthKey,
  meetsThreshold,
  monthBounds,
  nextMonthKey,
  previousMonthKey,
  reachedThresholds,
  remainingCalendarDaysForPeriod,
  scopeToAnalyticsQuery,
  warningThresholdBps,
} from '../src/utils/budget.js';
import {
  budgetCreateSchema,
  budgetPatchSchema,
} from '../src/validators/budget.validator.js';

test('budget threshold comparison uses exact integer arithmetic without premature rounding', () => {
  // 7999 cents of 10000 cents is 79.99% — MUST NOT meet 80% threshold.
  assert.equal(meetsThreshold(7999, 10000, 8000), false);
  assert.equal(meetsThreshold(8000, 10000, 8000), true);
  assert.equal(meetsThreshold(9999, 10000, 10000), false);
  assert.equal(meetsThreshold(10000, 10000, 10000), true);
  // 2 of 3 cents is 66.666...% — strictly less than 66.67% (6667 bps), strictly >= 66.66% (6666 bps)
  assert.equal(meetsThreshold(2, 3, 6667), false);
  assert.equal(meetsThreshold(2, 3, 6666), true);
  assert.equal(meetsThreshold(null, 10000, 5000), false);
  assert.equal(meetsThreshold(0, 10000, 1), false);
});

test('budget status rules distinguish NO_DATA, ON_TRACK, WARNING, REACHED, EXCEEDED', () => {
  const defaults = [5000, 8000, 10000];
  assert.equal(warningThresholdBps(defaults), 8000);
  assert.equal(classifyBudgetStatus(null, 10000, defaults), 'NO_DATA');
  assert.equal(classifyBudgetStatus(0, 10000, defaults), 'ON_TRACK');
  assert.equal(classifyBudgetStatus(7999, 10000, defaults), 'ON_TRACK');
  assert.equal(classifyBudgetStatus(8000, 10000, defaults), 'WARNING');
  assert.equal(classifyBudgetStatus(9999, 10000, defaults), 'WARNING');
  assert.equal(classifyBudgetStatus(10000, 10000, defaults), 'REACHED');
  assert.equal(classifyBudgetStatus(10001, 10000, defaults), 'EXCEEDED');
  // Custom thresholds with no threshold below 100% never emit WARNING before REACHED.
  assert.equal(warningThresholdBps([10000, 12000]), null);
  assert.equal(classifyBudgetStatus(9900, 10000, [10000, 12000]), 'ON_TRACK');
  assert.equal(classifyBudgetStatus(10000, 10000, [10000, 12000]), 'REACHED');
  assert.equal(classifyBudgetStatus(12000, 10000, [10000, 12000]), 'EXCEEDED');
  // Custom warning threshold (e.g., 60%, 90%) picks highest below 100%.
  assert.equal(warningThresholdBps([6000, 9000, 10000]), 9000);
  assert.equal(
    classifyBudgetStatus(8999, 10000, [6000, 9000, 10000]),
    'ON_TRACK',
  );
  assert.equal(
    classifyBudgetStatus(9000, 10000, [6000, 9000, 10000]),
    'WARNING',
  );
});

test('computeBudgetMetrics handles zero spend, missing data, overspending and separate forecast risk', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const zero = computeBudgetMetrics({
    amountMinor: 50000,
    thresholdsBps: [5000, 8000, 10000],
    observedAmountMinor: 0,
    availableBillingDays: 10,
    expectedDays: 10,
    incompleteAccountDays: 0,
    forecastAmountMinor: 0,
    forecastAvailable: true,
    periodKey: '2026-12',
    now,
  });
  assert.equal(zero.status, 'ON_TRACK');
  assert.equal(zero.remainingAmountMinor, 50000);
  assert.equal(zero.overspentAmountMinor, 0);
  assert.equal(zero.utilizationBps, 0);
  assert.equal(zero.forecastRisk, 'ON_TRACK');

  const missing = computeBudgetMetrics({
    amountMinor: 50000,
    thresholdsBps: [5000, 8000, 10000],
    observedAmountMinor: null,
    availableBillingDays: 0,
    expectedDays: 10,
    incompleteAccountDays: 10,
    forecastAmountMinor: null,
    forecastAvailable: false,
    periodKey: '2026-12',
    now,
  });
  assert.equal(missing.status, 'NO_DATA');
  assert.equal(missing.remainingAmountMinor, null);
  assert.equal(missing.utilizationBps, null);
  assert.equal(missing.averageObservedDailyAmountMinor, null);
  assert.equal(missing.forecastRisk, 'UNAVAILABLE');
  assert.equal(missing.missingBillingDays, 10);

  // On track today (40%) but projected to exceed (120%).
  const atRisk = computeBudgetMetrics({
    amountMinor: 50000,
    thresholdsBps: [5000, 8000, 10000],
    observedAmountMinor: 20000,
    availableBillingDays: 10,
    expectedDays: 10,
    incompleteAccountDays: 0,
    forecastAmountMinor: 60000,
    forecastAvailable: true,
    periodKey: '2026-12',
    now,
  });
  assert.equal(atRisk.status, 'ON_TRACK');
  assert.equal(atRisk.forecastRisk, 'PROJECTED_EXCEEDED');
  assert.equal(atRisk.forecastVarianceMinor, 10000);

  // Overspent.
  const over = computeBudgetMetrics({
    amountMinor: 50000,
    thresholdsBps: [5000, 8000, 10000],
    observedAmountMinor: 62500,
    availableBillingDays: 10,
    expectedDays: 10,
    incompleteAccountDays: 2,
    forecastAmountMinor: null,
    forecastAvailable: false,
    periodKey: '2026-12',
    now,
  });
  assert.equal(over.status, 'EXCEEDED');
  assert.equal(over.remainingAmountMinor, 0);
  assert.equal(over.overspentAmountMinor, 12500);
  assert.equal(over.utilizationBps, 12500);
  assert.equal(over.forecastRisk, 'UNAVAILABLE');
  assert.equal(over.incompleteAccountDays, 2);
});

test('UTC month boundaries handle leap February, non-leap February and rollover', () => {
  assert.equal(isValidMonthKey('2024-02'), true);
  assert.equal(isValidMonthKey('2024-13'), false);
  assert.equal(isValidMonthKey('1999-12'), false);
  assert.equal(monthBounds('2024-02').calendarDays, 29);
  assert.equal(monthBounds('2025-02').calendarDays, 28);
  assert.equal(previousMonthKey('2026-01'), '2025-12');
  assert.equal(nextMonthKey('2025-12'), '2026-01');
  assert.equal(
    elapsedCalendarDaysForPeriod('2024-02', new Date('2024-02-29T23:00:00Z')),
    29,
  );
  assert.equal(
    remainingCalendarDaysForPeriod('2024-02', new Date('2024-02-10T00:00:00Z')),
    20,
  );
  assert.equal(
    remainingCalendarDaysForPeriod('2024-01', new Date('2024-02-10T00:00:00Z')),
    0,
  );
  assert.equal(
    remainingCalendarDaysForPeriod('2024-03', new Date('2024-02-10T00:00:00Z')),
    31,
  );
});

test('reachedThresholds and formatAlertMessage return deterministic ordered alerts', () => {
  assert.deepEqual(
    reachedThresholds(8500, 10000, [10000, 5000, 8000]),
    [5000, 8000],
  );
  const message = formatAlertMessage({
    budgetName: 'AWS Compute',
    periodKey: '2026-12',
    thresholdBasisPoints: 8000,
    observedAmountMinor: 8000,
    limitAmountMinor: 10000,
    utilizationBps: 8000,
  });
  assert.match(message, /AWS Compute/);
  assert.match(message, /80%/);
  assert.match(message, /\$80\.00 of \$100\.00/);
});

test('budget validators reject zero/negative limits, duplicate thresholds, conflicting tags and unknown keys', () => {
  assert.equal(
    budgetCreateSchema.safeParse({
      name: 'Valid Budget',
      amountMinor: 10000,
      scope: { provider: 'AWS', projectMissing: true },
    }).success,
    true,
  );
  assert.equal(
    budgetCreateSchema.safeParse({ name: 'Zero Limit', amountMinor: 0 })
      .success,
    false,
  );
  assert.equal(
    budgetCreateSchema.safeParse({
      name: 'Duplicate Thresholds',
      amountMinor: 5000,
      thresholdsBps: [5000, 5000],
    }).success,
    false,
  );
  assert.equal(
    budgetCreateSchema.safeParse({
      name: 'Bad Tag Combo',
      amountMinor: 5000,
      scope: { project: 'alpha', projectMissing: true },
    }).success,
    false,
  );
  assert.equal(
    budgetCreateSchema.safeParse({
      name: 'Injected Workspace',
      amountMinor: 5000,
      workspaceId: '000000000000000000000001',
    }).success,
    false,
  );
  assert.equal(
    budgetCreateSchema.safeParse({
      name: 'Operator Scope',
      amountMinor: 5000,
      scope: { $where: '1==1' },
    }).success,
    false,
  );
  assert.equal(budgetPatchSchema.safeParse({}).success, false);
  const query = scopeToAnalyticsQuery({
    provider: 'AWS',
    service: 'EC2',
    teamMissing: true,
  });
  assert.deepEqual(query, {
    preset: 'currentMonth',
    excludeArchived: 'false',
    provider: 'AWS',
    service: 'EC2',
    teamMissing: 'true',
  });
});

test('computeBudgetMetrics rejects unsafe integer overflow', () => {
  assert.throws(
    () =>
      computeBudgetMetrics({
        amountMinor: Number.MAX_SAFE_INTEGER + 1,
        thresholdsBps: [5000],
        observedAmountMinor: 100,
        availableBillingDays: 1,
        expectedDays: 1,
        incompleteAccountDays: 0,
        forecastAmountMinor: null,
        forecastAvailable: false,
        periodKey: '2026-12',
      }),
    (err) => err.code === 'AMOUNT_OVERFLOW',
  );
});
