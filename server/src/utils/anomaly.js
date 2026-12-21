import { decimalUsd, safeInteger } from './analytics-money.js';

export const DETECTION_METHOD = 'rolling-median-mad';
export const METHODOLOGY_VERSION = 'rolling-median-mad-v1';
export const MAD_SCALE_FACTOR = 0.67448975;

export const DEFAULT_ANOMALY_CONFIG = Object.freeze({
  lookbackDays: 28,
  minObservations: 14,
  zThreshold: 3.5,
  minExcessMinor: 1000, // $10.00
  minRelativeIncreaseBps: 5000, // 50.00%
});

export const ANOMALY_SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];
export const ANOMALY_STATUSES = [
  'OPEN',
  'ACKNOWLEDGED',
  'RESOLVED',
  'DISMISSED',
];

export const SEVERITY_BANDS_MINOR = Object.freeze({
  CRITICAL: 50000, // >= $500.00
  HIGH: 15000, // >= $150.00
  MEDIUM: 5000, // >= $50.00
  LOW: 1000, // >= $10.00
});

/**
 * Compute exact median in half-cents (integer 2×cents) so even-length samples
 * yielding a .5-cent median are never rounded prematurely.
 */
export function medianHalfCents(centValues) {
  if (!centValues.length) return null;
  const sorted = [...centValues].map(safeInteger).sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return safeInteger(sorted[mid] * 2);
  return safeInteger(sorted[mid - 1] + sorted[mid]);
}

/**
 * Compute exact Median Absolute Deviation (MAD) in half-cents.
 * Each deviation is |2*v - baselineHalfCents| (integer half-cents).
 */
export function madHalfCents(centValues, baselineHalfCents) {
  if (!centValues.length) return null;
  const deviations = centValues
    .map((v) => Math.abs(safeInteger(v * 2) - baselineHalfCents))
    .sort((a, b) => a - b);
  const mid = Math.floor(deviations.length / 2);
  if (deviations.length % 2 === 1) return safeInteger(deviations[mid]);
  // For an even number of half-cent deviations, take exact average in half-cents
  // (could be quarter-cent, stored accurately as floating number for MAD).
  return (deviations[mid - 1] + deviations[mid]) / 2;
}

export function roundHalfCentsToMinor(halfCents) {
  const value = BigInt(safeInteger(halfCents));
  const sign = value < 0n ? -1n : 1n;
  const abs = value * sign;
  return safeInteger(Number(sign * ((abs + 1n) / 2n)));
}

export function formatHalfCentsUsd(halfCents) {
  const value = BigInt(safeInteger(halfCents));
  const sign = value < 0n ? '-' : '';
  const abs = value < 0n ? -value : value;
  const whole = abs / 200n;
  const remainder = abs % 200n;
  const cents = remainder / 2n;
  const half = remainder % 2n;
  return `${sign}$${whole}.${String(cents).padStart(2, '0')}${half === 1n ? '5' : ''}`;
}

export function classifySeverity(excessHalfCents, relativeIncreaseBps) {
  const relText =
    relativeIncreaseBps === null
      ? 'from a zero historical baseline'
      : `(+${(relativeIncreaseBps / 100).toFixed(2)}% vs baseline)`;
  if (excessHalfCents >= SEVERITY_BANDS_MINOR.CRITICAL * 2) {
    return {
      severity: 'CRITICAL',
      severityReason: `Excess spend reached at least $500.00 above baseline ${relText}.`,
    };
  }
  if (excessHalfCents >= SEVERITY_BANDS_MINOR.HIGH * 2) {
    return {
      severity: 'HIGH',
      severityReason: `Excess spend reached $150.00–$499.99 above baseline ${relText}.`,
    };
  }
  if (excessHalfCents >= SEVERITY_BANDS_MINOR.MEDIUM * 2) {
    return {
      severity: 'MEDIUM',
      severityReason: `Excess spend reached $50.00–$149.99 above baseline ${relText}.`,
    };
  }
  return {
    severity: 'LOW',
    severityReason: `Excess spend reached $10.00–$49.99 above baseline ${relText}.`,
  };
}

/**
 * Evaluate a single canonical (workspace, account, service, UTC date) point
 * strictly against its prior historical observations (caller excludes evaluated
 * date and any future dates).
 */
export function evaluateObservation(
  actualAmountMinor,
  historicalCentValues,
  config = DEFAULT_ANOMALY_CONFIG,
) {
  const actual = safeInteger(actualAmountMinor);
  const observationCount = historicalCentValues.length;
  if (observationCount < config.minObservations) {
    return {
      outcome: 'INSUFFICIENT_HISTORY',
      isAnomaly: false,
      historicalObservationCount: observationCount,
      historicalLookbackDays: config.lookbackDays,
    };
  }

  const baselineHC = medianHalfCents(historicalCentValues);
  const madHC = madHalfCents(historicalCentValues, baselineHC);
  const actualHC = safeInteger(actual * 2);
  const excessHC = safeInteger(actualHC - baselineHC);
  const baselineMinor = roundHalfCentsToMinor(baselineHC);
  const excessMinor = roundHalfCentsToMinor(excessHC);

  let relativeIncreaseBps = null;
  let meetsRelative = true;
  if (baselineHC > 0) {
    const sign = excessHC < 0 ? -1n : 1n;
    const absExcess = BigInt(excessHC) * sign;
    const rawBps =
      sign *
      ((absExcess * 10000n + BigInt(Math.floor(baselineHC / 2))) /
        BigInt(baselineHC));
    relativeIncreaseBps = safeInteger(Number(rawBps));
    meetsRelative =
      BigInt(excessHC) * 10000n >=
      BigInt(baselineHC) * BigInt(config.minRelativeIncreaseBps);
  }

  const aboveBaseline = excessHC > 0;
  const meetsExcess = excessHC >= config.minExcessMinor * 2;
  const zeroMadFallback = madHC === 0;
  let statisticalScore = null;
  let meetsZ = false;
  if (madHC > 0) {
    const score = MAD_SCALE_FACTOR * (excessHC / madHC);
    if (Number.isFinite(score)) {
      statisticalScore = Number(score.toFixed(4));
      meetsZ = score >= config.zThreshold;
    }
  } else {
    // Deterministic zero-variance fallback: rely strictly on monetary + relative thresholds.
    meetsZ = aboveBaseline && meetsExcess && meetsRelative;
  }

  const isAnomaly = aboveBaseline && meetsExcess && meetsRelative && meetsZ;
  const { severity, severityReason } = isAnomaly
    ? classifySeverity(excessHC, relativeIncreaseBps)
    : { severity: null, severityReason: null };

  return {
    outcome: isAnomaly ? 'ANOMALY' : 'NORMAL',
    isAnomaly,
    actualAmountMinor: actual,
    expectedAmountMinor: baselineMinor,
    expectedHalfCents: baselineHC,
    excessAmountMinor: excessMinor,
    excessHalfCents: excessHC,
    relativeIncreaseBps,
    historicalObservationCount: observationCount,
    historicalLookbackDays: config.lookbackDays,
    medianAbsoluteDeviation: Number((madHC / 2).toFixed(4)), // USD cents
    statisticalScore,
    zeroMadFallback,
    severity,
    severityReason,
  };
}

export function buildExplanation({
  provider,
  service,
  dateKey,
  result,
  lookbackFrom,
  lookbackTo,
  config = DEFAULT_ANOMALY_CONFIG,
}) {
  const actualStr = `$${decimalUsd(result.actualAmountMinor)}`;
  const baselineStr = formatHalfCentsUsd(result.expectedHalfCents);
  const excessStr = formatHalfCentsUsd(result.excessHalfCents);
  const relClause =
    result.relativeIncreaseBps === null
      ? 'from a $0.00 historical median baseline'
      : `representing a ${(result.relativeIncreaseBps / 100).toFixed(2)}% increase`;
  const statClause = result.zeroMadFallback
    ? 'Historical variance was zero (MAD = 0), so deterministic monetary and relative thresholds were applied.'
    : `Modified z-score was ${result.statisticalScore.toFixed(2)} (threshold ${config.zThreshold}).`;

  return `${provider} ${service} recorded ${actualStr} on ${dateKey} UTC compared with a historical median of ${baselineStr} across ${result.historicalObservationCount} observed days (${lookbackFrom} to ${lookbackTo}). Expenditure was ${excessStr} above baseline, ${relClause}. ${statClause} This indicates an unusual expenditure pattern, not a verified operational root cause.`;
}

export const INVESTIGATION_SUGGESTIONS = Object.freeze([
  'Review regional and tag breakdowns below for dimensions showing the largest observed increase.',
  'Open Cost Explorer with the pre-filled date and service scope to inspect daily trends and billing records.',
  'Verify whether the increase reflects expected traffic, deployments, or newly provisioned resources in your cloud console.',
  'Confirm billing CSV completeness if recent days are missing from the baseline window.',
]);

export const COVERAGE_CAVEAT =
  'Historical baselines use observed eligible UTC days (record presence as a coverage proxy). Missing days are excluded rather than zero-filled; observed $0.00 records are preserved. Provider billing completeness is not certified.';

export function isAllowedTransition(fromStatus, toStatus) {
  if (!ANOMALY_STATUSES.includes(fromStatus)) return false;
  if (!ANOMALY_STATUSES.includes(toStatus)) return false;
  return true;
}
