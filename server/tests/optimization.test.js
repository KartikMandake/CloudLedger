import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays } from '../src/utils/analytics-dates.js';
import { utcToday } from '../src/utils/billing.js';
import {
  evaluateIdleCompute,
  evaluateResourceRules,
  evaluateRightsizing,
  evaluateUnattachedStorage,
} from '../src/utils/optimization.js';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const TODAY = new Date(`${utcToday(NOW)}T00:00:00.000Z`);
const MIB = 1024 * 1024;

function makeObs(count, builder) {
  return Array.from({ length: count }, (_, idx) => {
    const d = addDays(TODAY, -(idx + 1));
    return {
      dateKey: utcToday(d),
      observationDate: d,
      ...builder(idx),
    };
  });
}

const baseCompute = {
  _id: 'res1',
  provider: 'AWS',
  resourceType: 'COMPUTE_INSTANCE',
  resourceName: 'Node 1',
  lifecycleState: 'RUNNING',
  configuration: { instanceType: 'm6i.2xlarge', vcpu: 8, memoryMiB: 32768 },
  currentMonthlyCostMinor: 28000,
  computeComponentCostMinor: 28000,
  costEstimateSource: 'SIMULATED_CATALOG',
  observedAt: NOW,
};

test('idle compute rule enforces CPU, network, observation count, freshness and separable compute cost', () => {
  const idleObs = makeObs(14, () => ({
    averageCpuUtilizationBps: 200,
    peakCpuUtilizationBps: 500,
    averageMemoryUtilizationBps: 1000,
    peakMemoryUtilizationBps: 1500,
    networkIngressBytes: 2 * MIB,
    networkEgressBytes: 3 * MIB,
  }));
  const rec = evaluateIdleCompute(baseCompute, idleObs, NOW);
  assert.equal(rec.outcome, 'RECOMMENDED');
  assert.equal(rec.estimatedMonthlySavingsMinor, 28000);
  assert.equal(rec.priority, 'HIGH');

  // Missing network must NOT be treated as zero.
  const noNet = makeObs(14, () => ({
    averageCpuUtilizationBps: 200,
    peakCpuUtilizationBps: 500,
    networkIngressBytes: null,
    networkEgressBytes: null,
  }));
  assert.equal(
    evaluateIdleCompute(baseCompute, noNet, NOW).outcome,
    'INSUFFICIENT_DATA',
  );

  // Incomplete history (11 days < 12).
  assert.equal(
    evaluateIdleCompute(baseCompute, idleObs.slice(0, 11), NOW).outcome,
    'INSUFFICIENT_DATA',
  );

  // Non-separable compute cost -> review-only (null savings).
  const unseparated = { ...baseCompute, computeComponentCostMinor: null };
  const reviewOnly = evaluateIdleCompute(unseparated, idleObs, NOW);
  assert.equal(reviewOnly.outcome, 'RECOMMENDED');
  assert.equal(reviewOnly.estimatedMonthlySavingsMinor, null);
  assert.equal(reviewOnly.dataQuality, 'REVIEW_ONLY');

  // Stale inventory (10 days old).
  const stale = { ...baseCompute, observedAt: addDays(NOW, -10) };
  assert.equal(
    evaluateIdleCompute(stale, idleObs, NOW).outcome,
    'STALE_EVIDENCE',
  );

  // High network disqualifies idle.
  const busyNet = makeObs(14, () => ({
    averageCpuUtilizationBps: 200,
    peakCpuUtilizationBps: 500,
    networkIngressBytes: 100 * MIB,
    networkEgressBytes: 100 * MIB,
  }));
  assert.equal(
    evaluateIdleCompute(baseCompute, busyNet, NOW).outcome,
    'NOT_APPLICABLE',
  );
});

test('rightsizing rule requires memory telemetry, candidate headroom and positive comparable savings', () => {
  const lowObs = makeObs(14, () => ({
    averageCpuUtilizationBps: 1200,
    peakCpuUtilizationBps: 2200,
    averageMemoryUtilizationBps: 1800,
    peakMemoryUtilizationBps: 2600,
  }));
  const rec = evaluateRightsizing(baseCompute, lowObs, NOW);
  assert.equal(rec.outcome, 'RECOMMENDED');
  assert.equal(rec.evidence.recommendedConfiguration, 'm6i.xlarge');
  assert.equal(rec.estimatedMonthlySavingsMinor, 14000); // 28000 - 14000
  assert.equal(rec.dataQuality, 'HIGH');

  // Missing memory -> review-only opportunity with NO target SKU or savings claim.
  const noMem = makeObs(14, () => ({
    averageCpuUtilizationBps: 1200,
    peakCpuUtilizationBps: 2200,
    averageMemoryUtilizationBps: null,
    peakMemoryUtilizationBps: null,
  }));
  const review = evaluateRightsizing(baseCompute, noMem, NOW);
  assert.equal(review.outcome, 'RECOMMENDED');
  assert.equal(review.estimatedMonthlySavingsMinor, null);
  assert.equal(review.evidence.recommendedConfiguration, null);
  assert.equal(review.dataQuality, 'REVIEW_ONLY');

  // High memory peak prevents downsizing despite low CPU.
  const highMem = makeObs(14, () => ({
    averageCpuUtilizationBps: 1200,
    peakCpuUtilizationBps: 2200,
    averageMemoryUtilizationBps: 7500,
    peakMemoryUtilizationBps: 9000,
  }));
  const blocked = evaluateRightsizing(baseCompute, highMem, NOW);
  assert.equal(blocked.estimatedMonthlySavingsMinor, null);
  assert.equal(blocked.dataQuality, 'REVIEW_ONLY');

  // Lower current cost than candidate -> no negative savings.
  const cheap = { ...baseCompute, currentMonthlyCostMinor: 10000 };
  const noSavings = evaluateRightsizing(cheap, lowObs, NOW);
  assert.equal(noSavings.estimatedMonthlySavingsMinor, null);
});

test('unattached storage handles attached state, sustained >=7d and missing duration/cost', () => {
  const attached = {
    _id: 'vol1',
    provider: 'AWS',
    resourceType: 'BLOCK_STORAGE',
    resourceName: 'Vol A',
    attachmentState: 'ATTACHED',
    configuration: { sizeGiB: 100, volumeType: 'gp3' },
    observedAt: NOW,
  };
  assert.equal(
    evaluateUnattachedStorage(attached, [], NOW).outcome,
    'NOT_APPLICABLE',
  );

  // Unattached only 3 days -> not sustained idle yet.
  const recent = {
    ...attached,
    attachmentState: 'UNATTACHED',
    unattachedSince: addDays(TODAY, -3),
    currentMonthlyCostMinor: 4000,
    costEstimateSource: 'SIMULATED_CATALOG',
  };
  assert.equal(
    evaluateUnattachedStorage(recent, [], NOW).outcome,
    'NOT_APPLICABLE',
  );

  // Unattached 12 days -> recommended with HIGH quality.
  const old = { ...recent, unattachedSince: addDays(TODAY, -12) };
  const rec = evaluateUnattachedStorage(old, [], NOW);
  assert.equal(rec.outcome, 'RECOMMENDED');
  assert.equal(rec.estimatedMonthlySavingsMinor, 4000);
  assert.equal(rec.dataQuality, 'HIGH');

  // Missing duration and missing cost -> LOW quality review-only.
  const unknown = {
    ...recent,
    unattachedSince: null,
    currentMonthlyCostMinor: null,
    costEstimateSource: 'UNAVAILABLE',
  };
  const unkRec = evaluateUnattachedStorage(unknown, [], NOW);
  assert.equal(unkRec.outcome, 'RECOMMENDED');
  assert.equal(unkRec.estimatedMonthlySavingsMinor, null);
  assert.equal(unkRec.dataQuality, 'LOW');
});

test('evaluateResourceRules deduplicates overlapping idle and rightsizing savings', () => {
  const idleObs = makeObs(14, () => ({
    averageCpuUtilizationBps: 150,
    peakCpuUtilizationBps: 300,
    averageMemoryUtilizationBps: 800,
    peakMemoryUtilizationBps: 1200,
    networkIngressBytes: 1 * MIB,
    networkEgressBytes: 1 * MIB,
  }));
  const results = evaluateResourceRules(baseCompute, idleObs, NOW);
  const idle = results.find((r) => r.ruleId === 'idle-compute-v1');
  const right = results.find((r) => r.ruleId === 'compute-rightsizing-v1');
  assert.equal(idle.outcome, 'RECOMMENDED');
  assert.equal(right.outcome, 'RECOMMENDED');
  // Idle wins precedence; rightsizing remains visible but excluded from savings total!
  assert.equal(idle.includedInSavingsTotal, true);
  assert.equal(right.includedInSavingsTotal, false);
});
