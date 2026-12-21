import { AppError } from './app-error.js';
import {
  addDays,
  daysBetween,
  monthStart,
  nextMonth,
} from './analytics-dates.js';
import {
  decimalUsd,
  divideRounded,
  percentageBps,
  safeInteger,
} from './analytics-money.js';
import { utcToday } from './billing.js';

export const DEFAULT_THRESHOLDS_BPS = [5000, 8000, 10000];
export const BUDGET_STATUSES = [
  'ON_TRACK',
  'WARNING',
  'REACHED',
  'EXCEEDED',
  'NO_DATA',
];
export const FORECAST_RISKS = ['ON_TRACK', 'PROJECTED_EXCEEDED', 'UNAVAILABLE'];

export function currentMonthKey(now = new Date()) {
  return utcToday(now).slice(0, 7);
}

export function isValidMonthKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  return year >= 2000 && year <= 2100 && month >= 1 && month <= 12;
}

export function monthBounds(periodKey) {
  if (!isValidMonthKey(periodKey))
    throw new AppError(
      'Use a valid UTC month in YYYY-MM format (2000-01 or later).',
      400,
      'INVALID_MONTH',
    );
  const year = Number(periodKey.slice(0, 4));
  const month = Number(periodKey.slice(5, 7)) - 1;
  const start = new Date(Date.UTC(year, month, 1));
  const end = addDays(nextMonth(start), -1);
  return {
    periodKey,
    from: start,
    to: end,
    fromStr: utcToday(start),
    toStr: utcToday(end),
    calendarDays: daysBetween(start, end),
  };
}

export function previousMonthKey(periodKey) {
  const { from } = monthBounds(periodKey);
  return utcToday(addDays(from, -1)).slice(0, 7);
}

export function nextMonthKey(periodKey) {
  const { from } = monthBounds(periodKey);
  return utcToday(nextMonth(from)).slice(0, 7);
}

export function remainingCalendarDaysForPeriod(periodKey, now = new Date()) {
  const todayStr = utcToday(now);
  const today = new Date(`${todayStr}T00:00:00.000Z`);
  const bounds = monthBounds(periodKey);
  const activeMonth = currentMonthKey(today);
  if (periodKey < activeMonth) return 0;
  if (periodKey > activeMonth) return bounds.calendarDays;
  return daysBetween(today, bounds.to);
}

export function elapsedCalendarDaysForPeriod(periodKey, now = new Date()) {
  const todayStr = utcToday(now);
  const today = new Date(`${todayStr}T00:00:00.000Z`);
  const bounds = monthBounds(periodKey);
  const activeMonth = currentMonthKey(today);
  if (periodKey < activeMonth) return bounds.calendarDays;
  if (periodKey > activeMonth) return 0;
  return daysBetween(bounds.from, today);
}

export function warningThresholdBps(thresholdsBps) {
  const sorted = [...thresholdsBps].sort((a, b) => a - b);
  const belowLimit = sorted.filter((value) => value < 10000);
  if (belowLimit.length === 0) return null;
  // Use the highest configured threshold below 100% as the warning marker
  // (e.g., 80% for [50%, 80%, 100%]); fall back cleanly for custom lists.
  return belowLimit[belowLimit.length - 1];
}

/**
 * Determine whether observedMinor (integer cents) has reached thresholdBps
 * relative to limitMinor (positive integer cents) without floating-point or
 * premature rounding:
 *   observedMinor / limitMinor >= thresholdBps / 10000
 *   <=> observedMinor * 10000 >= limitMinor * thresholdBps  (exact BigInt)
 */
export function meetsThreshold(observedMinor, limitMinor, thresholdBps) {
  if (
    observedMinor === null ||
    !Number.isSafeInteger(observedMinor) ||
    !Number.isSafeInteger(limitMinor) ||
    limitMinor <= 0 ||
    !Number.isSafeInteger(thresholdBps) ||
    thresholdBps <= 0
  )
    return false;
  return (
    BigInt(observedMinor) * 10000n >= BigInt(limitMinor) * BigInt(thresholdBps)
  );
}

export function classifyBudgetStatus(observedMinor, limitMinor, thresholdsBps) {
  if (observedMinor === null) return 'NO_DATA';
  safeInteger(observedMinor);
  safeInteger(limitMinor);
  if (limitMinor <= 0)
    throw new AppError('Budget limit must be positive.', 400, 'INVALID_BUDGET');
  if (observedMinor > limitMinor) return 'EXCEEDED';
  if (observedMinor === limitMinor) return 'REACHED';
  const warn = warningThresholdBps(thresholdsBps);
  if (warn !== null && meetsThreshold(observedMinor, limitMinor, warn))
    return 'WARNING';
  return 'ON_TRACK';
}

export function computeBudgetMetrics({
  amountMinor,
  thresholdsBps,
  observedAmountMinor,
  availableBillingDays,
  expectedDays,
  incompleteAccountDays,
  forecastAmountMinor,
  forecastAvailable,
  periodKey,
  now = new Date(),
}) {
  const limitMinor = safeInteger(amountMinor);
  const observed =
    observedAmountMinor === null ? null : safeInteger(observedAmountMinor);
  const remainingAmountMinor =
    observed === null ? null : safeInteger(Math.max(0, limitMinor - observed));
  const overspentAmountMinor =
    observed === null ? 0 : safeInteger(Math.max(0, observed - limitMinor));
  const utilizationBps =
    observed === null ? null : percentageBps(observed, limitMinor);
  const averageObservedDailyAmountMinor =
    observed === null || availableBillingDays <= 0
      ? null
      : divideRounded(observed, availableBillingDays);
  const status = classifyBudgetStatus(observed, limitMinor, thresholdsBps);
  const forecast =
    forecastAvailable && forecastAmountMinor !== null
      ? safeInteger(forecastAmountMinor)
      : null;
  const forecastVarianceMinor =
    forecast === null ? null : safeInteger(forecast - limitMinor);
  const forecastRisk =
    forecast === null
      ? 'UNAVAILABLE'
      : forecast > limitMinor
        ? 'PROJECTED_EXCEEDED'
        : 'ON_TRACK';
  return {
    limitAmountMinor: limitMinor,
    observedAmountMinor: observed,
    remainingAmountMinor,
    overspentAmountMinor,
    utilizationBps,
    averageObservedDailyAmountMinor,
    availableBillingDays,
    missingBillingDays: Math.max(0, expectedDays - availableBillingDays),
    incompleteAccountDays,
    daysRemaining: remainingCalendarDaysForPeriod(periodKey, now),
    status,
    forecastAmountMinor: forecast,
    forecastVarianceMinor,
    forecastAvailable: forecast !== null,
    forecastRisk,
  };
}

export function reachedThresholds(observedMinor, limitMinor, thresholdsBps) {
  if (observedMinor === null) return [];
  return [...thresholdsBps]
    .sort((a, b) => a - b)
    .filter((thresholdBps) =>
      meetsThreshold(observedMinor, limitMinor, thresholdBps),
    );
}

export function formatAlertMessage({
  budgetName,
  periodKey,
  thresholdBasisPoints,
  observedAmountMinor,
  limitAmountMinor,
  utilizationBps,
}) {
  const thresholdPct = (thresholdBasisPoints / 100).toFixed(
    thresholdBasisPoints % 100 === 0 ? 0 : 2,
  );
  const actualPct = (utilizationBps / 100).toFixed(2);
  return `${budgetName} reached the ${thresholdPct}% threshold for ${periodKey} UTC ($${decimalUsd(observedAmountMinor)} of $${decimalUsd(limitAmountMinor)}, ${actualPct}%).`;
}

export function normalizeScope(scope = {}) {
  const normalized = {
    provider: scope.provider || null,
    cloudAccountId: scope.cloudAccountId || null,
    service: scope.service || null,
    region: scope.region || null,
    project: scope.projectMissing ? null : scope.project || null,
    team: scope.teamMissing ? null : scope.team || null,
    environment: scope.environmentMissing ? null : scope.environment || null,
    projectMissing: Boolean(scope.projectMissing),
    teamMissing: Boolean(scope.teamMissing),
    environmentMissing: Boolean(scope.environmentMissing),
  };
  return normalized;
}

export function scopeToAnalyticsQuery(scope = {}) {
  const query = { preset: 'currentMonth', excludeArchived: 'false' };
  if (scope.provider) query.provider = scope.provider;
  if (scope.cloudAccountId) query.cloudAccountId = String(scope.cloudAccountId);
  if (scope.service) query.service = scope.service;
  if (scope.region) query.region = scope.region;
  for (const tag of ['project', 'team', 'environment']) {
    if (scope[`${tag}Missing`]) query[`${tag}Missing`] = 'true';
    else if (scope[tag]) query[tag] = scope[tag];
  }
  return query;
}

export function scopeSummary(scope = {}, accountMap = new Map()) {
  const parts = [];
  if (scope.provider) parts.push(`Provider: ${scope.provider}`);
  if (scope.cloudAccountId) {
    const name = accountMap.get(String(scope.cloudAccountId))?.accountName;
    parts.push(`Account: ${name || String(scope.cloudAccountId)}`);
  }
  if (scope.service) parts.push(`Service: ${scope.service}`);
  if (scope.region) parts.push(`Region: ${scope.region}`);
  for (const tag of ['project', 'team', 'environment']) {
    const label = tag[0].toUpperCase() + tag.slice(1);
    if (scope[`${tag}Missing`]) parts.push(`${label}: Unallocated`);
    else if (scope[tag]) parts.push(`${label}: ${scope[tag]}`);
  }
  return parts.length ? parts.join(' · ') : 'Entire workspace';
}

export function monthStartDate(now = new Date()) {
  return monthStart(new Date(`${utcToday(now)}T00:00:00.000Z`));
}
