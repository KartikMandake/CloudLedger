import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_ANOMALY_CONFIG,
  buildExplanation,
  classifySeverity,
  evaluateObservation,
  formatHalfCentsUsd,
  madHalfCents,
  medianHalfCents,
  roundHalfCentsToMinor,
} from '../src/utils/anomaly.js';

test('median and MAD preserve exact half-cent medians without premature rounding', () => {
  // Odd sample: [100, 200, 300] -> median 200 cents (400 half-cents)
  assert.equal(medianHalfCents([300, 100, 200]), 400);
  // Even sample producing half-cent median: [100, 101] -> 100.5 cents (201 half-cents)
  assert.equal(medianHalfCents([100, 101]), 201);
  assert.equal(formatHalfCentsUsd(201), '$1.005');
  assert.equal(roundHalfCentsToMinor(201), 101);
  // Deviations from 201 half-cents: |200-201|=1, |202-201|=1 -> MAD = 1 half-cent (0.5 cent)
  assert.equal(madHalfCents([100, 101], 201), 1);
  assert.equal(medianHalfCents([]), null);
});

test('evaluateObservation flags genuine spikes and rejects normal variations', () => {
  const history = [
    2000, 2100, 1950, 2050, 2000, 1900, 2150, 2020, 1980, 2040, 2010, 1990,
    2060, 1970,
  ]; // 14 days around $20.00
  const normal = evaluateObservation(2150, history);
  assert.equal(normal.outcome, 'NORMAL');
  assert.equal(normal.isAnomaly, false);

  const spike = evaluateObservation(8500, history);
  assert.equal(spike.outcome, 'ANOMALY');
  assert.equal(spike.isAnomaly, true);
  assert.ok(spike.statisticalScore > 3.5);
  assert.equal(spike.zeroMadFallback, false);
  assert.equal(spike.severity, 'MEDIUM'); // $65.00 excess
  assert.ok(spike.relativeIncreaseBps > 30000);
});

test('zero MAD applies deterministic monetary and relative fallback without Infinity', () => {
  const flatHistory = Array(14).fill(2000); // all exactly $20.00 -> MAD = 0
  // Small increase ($5.00) -> below minExcessMinor ($10.00)
  const small = evaluateObservation(2500, flatHistory);
  assert.equal(small.isAnomaly, false);
  assert.equal(small.zeroMadFallback, true);
  assert.equal(small.statisticalScore, null);

  // Above $10.00 excess ($15.00) AND >= 50% (+75%) -> detected cleanly!
  const qualified = evaluateObservation(3500, flatHistory);
  assert.equal(qualified.isAnomaly, true);
  assert.equal(qualified.zeroMadFallback, true);
  assert.equal(qualified.statisticalScore, null);
  assert.equal(qualified.severity, 'LOW');

  // High excess on huge flat baseline: $20.00 excess on $1000.00 (+2%) -> fails relative 50% check
  const bigBase = Array(14).fill(100000);
  const lowPct = evaluateObservation(102000, bigBase);
  assert.equal(lowPct.isAnomaly, false);
});

test('zero baseline returns null relativeIncreaseBps and qualifies via absolute excess', () => {
  const zeroHistory = Array(14).fill(0);
  const below = evaluateObservation(999, zeroHistory);
  assert.equal(below.isAnomaly, false);
  assert.equal(below.relativeIncreaseBps, null);

  const exact = evaluateObservation(1000, zeroHistory);
  assert.equal(exact.isAnomaly, true);
  assert.equal(exact.relativeIncreaseBps, null);
  assert.equal(exact.severity, 'LOW');
  assert.equal(exact.excessAmountMinor, 1000);
});

test('insufficient history returns explicit INSUFFICIENT_HISTORY outcome', () => {
  const short = Array(13).fill(2000);
  const res = evaluateObservation(90000, short);
  assert.equal(res.outcome, 'INSUFFICIENT_HISTORY');
  assert.equal(res.isAnomaly, false);
  assert.equal(res.historicalObservationCount, 13);
});

test('severity boundaries scale monotonically with monetary excess', () => {
  assert.equal(classifySeverity(1000 * 2, 10000).severity, 'LOW');
  assert.equal(classifySeverity(4999 * 2, 500000).severity, 'LOW');
  assert.equal(classifySeverity(5000 * 2, 6000).severity, 'MEDIUM');
  assert.equal(classifySeverity(14999 * 2, 6000).severity, 'MEDIUM');
  assert.equal(classifySeverity(15000 * 2, 6000).severity, 'HIGH');
  assert.equal(classifySeverity(49999 * 2, 6000).severity, 'HIGH');
  assert.equal(classifySeverity(50000 * 2, 6000).severity, 'CRITICAL');
});

test('half-cent excess boundary prevents trivial rounding from crossing minimum excess', () => {
  // 14-day history: 7 days at 1000, 7 days at 1001 -> median = 1000.5 cents (2001 half-cents)
  const history = [...Array(7).fill(1000), ...Array(7).fill(1001)];
  // actual = 2000 cents -> excess = 999.5 cents (1999 half-cents) < 1000 cents (2000 half-cents)
  const justBelow = evaluateObservation(2000, history);
  assert.equal(justBelow.isAnomaly, false);
  // actual = 2001 cents -> excess = 1000.5 cents (2001 half-cents) >= 1000 cents
  const justAbove = evaluateObservation(2001, history);
  assert.equal(justAbove.isAnomaly, true);
});

test('buildExplanation cites exact amounts, window and non-causal disclaimer', () => {
  const history = Array(14).fill(2000);
  const res = evaluateObservation(8500, history);
  const text = buildExplanation({
    provider: 'AWS',
    service: 'EC2',
    dateKey: '2026-12-10',
    result: res,
    lookbackFrom: '2026-11-12',
    lookbackTo: '2026-12-09',
    config: DEFAULT_ANOMALY_CONFIG,
  });
  assert.match(text, /AWS EC2/);
  assert.match(text, /\$85\.00/);
  assert.match(text, /\$20\.00/);
  assert.match(text, /\$65\.00/);
  assert.match(text, /325\.00%/);
  assert.match(text, /not a verified operational root cause/i);
});

test('evaluateObservation rejects unsafe integer overflow', () => {
  assert.throws(
    () => evaluateObservation(Number.MAX_SAFE_INTEGER + 1, Array(14).fill(100)),
    (err) => err.code === 'AMOUNT_OVERFLOW',
  );
});
