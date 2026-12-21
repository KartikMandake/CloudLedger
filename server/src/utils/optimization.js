import { decimalUsd, safeInteger } from './analytics-money.js';
import { addDays, daysBetween } from './analytics-dates.js';
import { utcToday } from './billing.js';

export const MAX_EVIDENCE_AGE_DAYS = 7;
export const DEFAULT_RULE_THRESHOLDS = Object.freeze({
  lookbackDays: 14,
  minObservations: 12,
  idleMaxAvgCpuBps: 500, // 5.00%
  idleMaxPeakCpuBps: 1000, // 10.00%
  idleMaxDailyNetworkBytes: 50 * 1024 * 1024, // 50 MiB/day conservative threshold
  rightsizingMaxAvgCpuBps: 3000, // 30.00%
  rightsizingMaxPeakCpuBps: 6000, // 60.00%
  rightsizingCpuHeadroomBps: 6500, // target must keep peak <= 65% of resized vCPU
  rightsizingMemoryHeadroomBps: 7500, // target must keep peak <= 75% of resized RAM
  unattachedMinDays: 7,
});

/**
 * Versioned simulated SKU catalog (USD cents / month).
 * Explicitly NOT official live cloud provider pricing.
 */
export const CATALOG_VERSION = 'simulated-sku-catalog-v1';
export const SIMULATED_COMPUTE_CATALOG = Object.freeze({
  AWS: [
    {
      instanceType: 'm6i.large',
      vcpu: 2,
      memoryMiB: 8192,
      monthlyCostMinor: 7000,
    },
    {
      instanceType: 'm6i.xlarge',
      vcpu: 4,
      memoryMiB: 16384,
      monthlyCostMinor: 14000,
    },
    {
      instanceType: 'm6i.2xlarge',
      vcpu: 8,
      memoryMiB: 32768,
      monthlyCostMinor: 28000,
    },
  ],
  AZURE: [
    {
      instanceType: 'Standard_D2s_v5',
      vcpu: 2,
      memoryMiB: 8192,
      monthlyCostMinor: 7200,
    },
    {
      instanceType: 'Standard_D4s_v5',
      vcpu: 4,
      memoryMiB: 16384,
      monthlyCostMinor: 14400,
    },
    {
      instanceType: 'Standard_D8s_v5',
      vcpu: 8,
      memoryMiB: 32768,
      monthlyCostMinor: 28800,
    },
  ],
  GCP: [
    {
      instanceType: 'n2-standard-2',
      vcpu: 2,
      memoryMiB: 8192,
      monthlyCostMinor: 7100,
    },
    {
      instanceType: 'n2-standard-4',
      vcpu: 4,
      memoryMiB: 16384,
      monthlyCostMinor: 14200,
    },
    {
      instanceType: 'n2-standard-8',
      vcpu: 8,
      memoryMiB: 32768,
      monthlyCostMinor: 28400,
    },
  ],
});

export function isEvidenceFresh(observedAt, now = new Date()) {
  if (!observedAt) return false;
  const ageMs = now.getTime() - new Date(observedAt).getTime();
  return ageMs >= -86400000 && ageMs <= MAX_EVIDENCE_AGE_DAYS * 86400000;
}

function priorityFromSavings(savingsMinor, dataQuality = 'HIGH') {
  if (savingsMinor === null) return 'LOW';
  if (savingsMinor >= 15000) return 'HIGH';
  if (savingsMinor >= 5000) return 'MEDIUM';
  return dataQuality === 'REVIEW_ONLY' ? 'LOW' : 'LOW';
}

function average(values) {
  if (!values.length) return null;
  const sum = values.reduce((acc, v) => acc + BigInt(v), 0n);
  return safeInteger(
    Number(
      (sum + BigInt(Math.floor(values.length / 2))) / BigInt(values.length),
    ),
  );
}

function findRightsizingCandidate(
  provider,
  currentConfig,
  peakCpuBps,
  peakMemBps,
) {
  const catalog = SIMULATED_COMPUTE_CATALOG[provider];
  if (!catalog || !currentConfig?.vcpu || !currentConfig?.memoryMiB)
    return null;
  const requiredVcpu =
    (currentConfig.vcpu * peakCpuBps) /
    DEFAULT_RULE_THRESHOLDS.rightsizingCpuHeadroomBps;
  const requiredMem =
    (currentConfig.memoryMiB * peakMemBps) /
    DEFAULT_RULE_THRESHOLDS.rightsizingMemoryHeadroomBps;
  const smaller = catalog
    .filter(
      (sku) =>
        sku.vcpu < currentConfig.vcpu &&
        sku.vcpu >= requiredVcpu &&
        sku.memoryMiB >= requiredMem,
    )
    .sort((a, b) => a.monthlyCostMinor - b.monthlyCostMinor);
  return smaller[0] || null;
}

function eligibleWindowObservations(
  observations,
  now = new Date(),
  lookbackDays = 14,
) {
  const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
  const yesterday = addDays(today, -1);
  const start = addDays(yesterday, -(lookbackDays - 1));
  const startStr = utcToday(start);
  const endStr = utcToday(yesterday);
  return observations.filter(
    (o) => o.dateKey >= startStr && o.dateKey <= endStr,
  );
}

/**
 * Rule A: Idle compute detection (idle-compute-v1)
 */
export function evaluateIdleCompute(resource, observations, now = new Date()) {
  if (
    resource.resourceType !== 'COMPUTE_INSTANCE' ||
    resource.lifecycleState !== 'RUNNING'
  ) {
    return null;
  }
  if (!isEvidenceFresh(resource.observedAt, now)) {
    return { ruleId: 'idle-compute-v1', outcome: 'STALE_EVIDENCE' };
  }
  const window = eligibleWindowObservations(
    observations,
    now,
    DEFAULT_RULE_THRESHOLDS.lookbackDays,
  );
  const cpuRows = window.filter(
    (o) =>
      o.averageCpuUtilizationBps !== null && o.peakCpuUtilizationBps !== null,
  );
  const netRows = window.filter(
    (o) => o.networkIngressBytes !== null && o.networkEgressBytes !== null,
  );
  if (
    cpuRows.length < DEFAULT_RULE_THRESHOLDS.minObservations ||
    netRows.length < DEFAULT_RULE_THRESHOLDS.minObservations
  ) {
    return { ruleId: 'idle-compute-v1', outcome: 'INSUFFICIENT_DATA' };
  }

  const avgCpu = average(cpuRows.map((o) => o.averageCpuUtilizationBps));
  const peakCpu = Math.max(...cpuRows.map((o) => o.peakCpuUtilizationBps));
  const maxDailyNet = Math.max(
    ...netRows.map((o) => o.networkIngressBytes + o.networkEgressBytes),
  );

  if (
    avgCpu > DEFAULT_RULE_THRESHOLDS.idleMaxAvgCpuBps ||
    peakCpu > DEFAULT_RULE_THRESHOLDS.idleMaxPeakCpuBps ||
    maxDailyNet > DEFAULT_RULE_THRESHOLDS.idleMaxDailyNetworkBytes
  ) {
    return { ruleId: 'idle-compute-v1', outcome: 'NOT_APPLICABLE' };
  }

  // Only estimate recurring compute component savings when separable; never claim
  // full elimination of unrelated storage/networking charges.
  const hasSeparableCompute =
    resource.computeComponentCostMinor !== null &&
    Number.isSafeInteger(resource.computeComponentCostMinor) &&
    resource.computeComponentCostMinor > 0;
  const savingsMinor = hasSeparableCompute
    ? resource.computeComponentCostMinor
    : null;
  const dataQuality = hasSeparableCompute ? 'HIGH' : 'REVIEW_ONLY';

  return {
    ruleId: 'idle-compute-v1',
    ruleVersion: 'v1',
    category: 'IDLE_COMPUTE',
    outcome: 'RECOMMENDED',
    title: `Review idle ${resource.provider} compute instance ${resource.resourceName}`,
    description:
      'Running compute instance showed sustained low CPU and network activity across the latest 14 complete UTC days.',
    priority: priorityFromSavings(savingsMinor, dataQuality),
    estimatedMonthlySavingsMinor: savingsMinor,
    estimateSource: hasSeparableCompute
      ? resource.costEstimateSource
      : 'UNAVAILABLE',
    dataQuality,
    mutuallyExclusiveGroup: `compute:${resource._id}`,
    evidence: {
      summary: `${resource.resourceName} (${resource.configuration?.instanceType || 'unknown size'}) averaged ${(avgCpu / 100).toFixed(2)}% CPU (peak ${(peakCpu / 100).toFixed(2)}%) and stayed under ${(maxDailyNet / (1024 * 1024)).toFixed(2)} MiB/day network across ${cpuRows.length} observed days.${hasSeparableCompute ? ` Conditional compute component savings: $${decimalUsd(savingsMinor)}/mo.` : ' Compute cost component could not be separated; review-only opportunity.'}`,
      observationDays: cpuRows.length,
      lookbackDays: DEFAULT_RULE_THRESHOLDS.lookbackDays,
      averageCpuBps: avgCpu,
      peakCpuBps: peakCpu,
      averageMemoryBps: null,
      peakMemoryBps: null,
      maxDailyNetworkBytes: maxDailyNet,
      unattachedDays: null,
      currentConfiguration: resource.configuration?.instanceType || null,
      recommendedConfiguration: 'Stop / schedule / retire after verification',
      currentMonthlyCostMinor: resource.currentMonthlyCostMinor,
      recommendedMonthlyCostMinor: hasSeparableCompute ? 0 : null,
      suggestedAction:
        'Verify workload ownership and dependencies, then evaluate stopping, scheduling, or retiring the instance.',
      preconditions: [
        'Confirm no active scheduled jobs, DNS endpoints, or failover roles rely on this instance.',
        'Verify backups or snapshots exist for any attached data.',
      ],
      risks: [
        'Stopping a standby or burst workload can disrupt unplanned traffic or batch jobs.',
        'Residual storage/IP charges may continue after stopping compute.',
      ],
      limitations: [
        'CloudLedger never stops or terminates infrastructure automatically.',
        'Savings are conditional estimates, not verified realized savings.',
      ],
    },
  };
}

/**
 * Rule B: Compute rightsizing (compute-rightsizing-v1)
 */
export function evaluateRightsizing(resource, observations, now = new Date()) {
  if (
    resource.resourceType !== 'COMPUTE_INSTANCE' ||
    resource.lifecycleState !== 'RUNNING'
  ) {
    return null;
  }
  if (!isEvidenceFresh(resource.observedAt, now)) {
    return { ruleId: 'compute-rightsizing-v1', outcome: 'STALE_EVIDENCE' };
  }
  const window = eligibleWindowObservations(
    observations,
    now,
    DEFAULT_RULE_THRESHOLDS.lookbackDays,
  );
  const cpuRows = window.filter(
    (o) =>
      o.averageCpuUtilizationBps !== null && o.peakCpuUtilizationBps !== null,
  );
  if (cpuRows.length < DEFAULT_RULE_THRESHOLDS.minObservations) {
    return { ruleId: 'compute-rightsizing-v1', outcome: 'INSUFFICIENT_DATA' };
  }

  const avgCpu = average(cpuRows.map((o) => o.averageCpuUtilizationBps));
  const peakCpu = Math.max(...cpuRows.map((o) => o.peakCpuUtilizationBps));
  if (
    avgCpu >= DEFAULT_RULE_THRESHOLDS.rightsizingMaxAvgCpuBps ||
    peakCpu >= DEFAULT_RULE_THRESHOLDS.rightsizingMaxPeakCpuBps
  ) {
    return { ruleId: 'compute-rightsizing-v1', outcome: 'NOT_APPLICABLE' };
  }

  const memRows = window.filter(
    (o) =>
      o.averageMemoryUtilizationBps !== null &&
      o.peakMemoryUtilizationBps !== null,
  );
  const hasMemory = memRows.length >= DEFAULT_RULE_THRESHOLDS.minObservations;
  const avgMem = hasMemory
    ? average(memRows.map((o) => o.averageMemoryUtilizationBps))
    : null;
  const peakMem = hasMemory
    ? Math.max(...memRows.map((o) => o.peakMemoryUtilizationBps))
    : null;

  const candidate = hasMemory
    ? findRightsizingCandidate(
        resource.provider,
        resource.configuration,
        peakCpu,
        peakMem,
      )
    : null;
  const hasComparableCost =
    candidate &&
    resource.currentMonthlyCostMinor !== null &&
    resource.currentMonthlyCostMinor > candidate.monthlyCostMinor;
  const savingsMinor = hasComparableCost
    ? safeInteger(resource.currentMonthlyCostMinor - candidate.monthlyCostMinor)
    : null;
  const dataQuality = hasComparableCost ? 'HIGH' : 'REVIEW_ONLY';

  return {
    ruleId: 'compute-rightsizing-v1',
    ruleVersion: 'v1',
    category: 'RIGHTSIZING',
    outcome: 'RECOMMENDED',
    title: hasComparableCost
      ? `Rightsize ${resource.resourceName} to ${candidate.instanceType}`
      : `Review ${resource.resourceName} for potential rightsizing`,
    description: hasMemory
      ? 'Sustained low CPU and observed memory usage indicate a smaller compatible SKU may fit with conservative headroom.'
      : 'Low CPU utilization observed, but memory metrics are incomplete; review-only opportunity with no target SKU.',
    priority: priorityFromSavings(savingsMinor, dataQuality),
    estimatedMonthlySavingsMinor: savingsMinor,
    estimateSource: hasComparableCost ? 'SIMULATED_CATALOG' : 'UNAVAILABLE',
    dataQuality,
    mutuallyExclusiveGroup: `compute:${resource._id}`,
    evidence: {
      summary: hasComparableCost
        ? `${resource.resourceName} (${resource.configuration.instanceType}) averaged ${(avgCpu / 100).toFixed(2)}% CPU (peak ${(peakCpu / 100).toFixed(2)}%) and ${(avgMem / 100).toFixed(2)}% memory (peak ${(peakMem / 100).toFixed(2)}%). Simulated candidate ${candidate.instanceType} estimates $${decimalUsd(savingsMinor)}/mo savings.`
        : `${resource.resourceName} averaged ${(avgCpu / 100).toFixed(2)}% CPU (peak ${(peakCpu / 100).toFixed(2)}%) across ${cpuRows.length} days, but ${hasMemory ? 'no lower-cost compatible SKU/cost estimate matched capacity headroom' : 'sufficient memory metrics were unavailable'}.`,
      observationDays: cpuRows.length,
      lookbackDays: DEFAULT_RULE_THRESHOLDS.lookbackDays,
      averageCpuBps: avgCpu,
      peakCpuBps: peakCpu,
      averageMemoryBps: avgMem,
      peakMemoryBps: peakMem,
      maxDailyNetworkBytes: null,
      unattachedDays: null,
      currentConfiguration: resource.configuration?.instanceType || null,
      recommendedConfiguration: candidate?.instanceType || null,
      currentMonthlyCostMinor: resource.currentMonthlyCostMinor,
      recommendedMonthlyCostMinor: hasComparableCost
        ? candidate.monthlyCostMinor
        : null,
      suggestedAction: hasComparableCost
        ? `Benchmark workload on ${candidate.instanceType} before resizing during a maintenance window.`
        : 'Collect at least 12 days of memory telemetry and verify workload sizing before changing instance type.',
      preconditions: [
        'CPU utilization alone does not establish safe rightsizing; confirm memory, disk IOPS, and burst headroom.',
        'Run application benchmarking and verify rollback procedures before resizing.',
      ],
      risks: [
        'Downsizing can introduce CPU throttling or out-of-memory errors during rare seasonal peaks.',
      ],
      limitations: [
        `Target pricing uses ${CATALOG_VERSION} simulated estimates, not official provider rates.`,
        'Conditional savings estimate only; not verified realized savings.',
      ],
    },
  };
}

/**
 * Rule C: Unattached storage (unattached-storage-v1)
 */
export function evaluateUnattachedStorage(
  resource,
  _observations,
  now = new Date(),
) {
  if (resource.resourceType !== 'BLOCK_STORAGE') return null;
  if (!isEvidenceFresh(resource.observedAt, now)) {
    return { ruleId: 'unattached-storage-v1', outcome: 'STALE_EVIDENCE' };
  }
  if (resource.attachmentState !== 'UNATTACHED') {
    return { ruleId: 'unattached-storage-v1', outcome: 'NOT_APPLICABLE' };
  }
  const hasHistory = Boolean(resource.unattachedSince);
  const unattachedDays = hasHistory
    ? Math.max(0, daysBetween(new Date(resource.unattachedSince), now) - 1)
    : null;
  if (
    hasHistory &&
    unattachedDays < DEFAULT_RULE_THRESHOLDS.unattachedMinDays
  ) {
    return { ruleId: 'unattached-storage-v1', outcome: 'NOT_APPLICABLE' };
  }
  const hasCost =
    resource.currentMonthlyCostMinor !== null &&
    Number.isSafeInteger(resource.currentMonthlyCostMinor) &&
    resource.currentMonthlyCostMinor > 0;
  const savingsMinor = hasCost ? resource.currentMonthlyCostMinor : null;
  const dataQuality = hasHistory && hasCost ? 'HIGH' : 'LOW';

  return {
    ruleId: 'unattached-storage-v1',
    ruleVersion: 'v1',
    category: 'UNATTACHED_STORAGE',
    outcome: 'RECOMMENDED',
    title: hasHistory
      ? `Review unattached volume ${resource.resourceName} (${unattachedDays}d)`
      : `Review currently unattached volume ${resource.resourceName}`,
    description: hasHistory
      ? `Block storage volume has been explicitly reported unattached for at least ${unattachedDays} days.`
      : 'Block storage volume is currently unattached; attachment history duration is unavailable.',
    priority: priorityFromSavings(savingsMinor, dataQuality),
    estimatedMonthlySavingsMinor: savingsMinor,
    estimateSource: hasCost ? resource.costEstimateSource : 'UNAVAILABLE',
    dataQuality,
    mutuallyExclusiveGroup: `storage:${resource._id}`,
    evidence: {
      summary: `${resource.resourceName} (${resource.configuration?.sizeGiB || '?'} GiB ${resource.configuration?.volumeType || 'volume'}) is UNATTACHED${hasHistory ? ` since ${utcToday(new Date(resource.unattachedSince))} (${unattachedDays} days)` : ' (unknown duration)'}.${hasCost ? ` Conditional recurring estimate: $${decimalUsd(savingsMinor)}/mo.` : ' No cost estimate available.'}`,
      observationDays: unattachedDays || 0,
      lookbackDays: DEFAULT_RULE_THRESHOLDS.unattachedMinDays,
      averageCpuBps: null,
      peakCpuBps: null,
      averageMemoryBps: null,
      peakMemoryBps: null,
      maxDailyNetworkBytes: null,
      unattachedDays,
      currentConfiguration:
        `${resource.configuration?.sizeGiB || '?'} GiB ${resource.configuration?.volumeType || ''}`.trim(),
      recommendedConfiguration:
        'Snapshot / retain / remove after ownership review',
      currentMonthlyCostMinor: resource.currentMonthlyCostMinor,
      recommendedMonthlyCostMinor: hasCost ? 0 : null,
      suggestedAction:
        'Confirm ownership, retention requirements, and backup snapshots before scheduling archival or removal.',
      preconditions: [
        'Verify no disaster-recovery, compliance, or blue/green deployment workflow retains this volume.',
        'Create a snapshot if data recovery may be required.',
      ],
      risks: [
        'Deleting an unattached volume without a snapshot is irreversible.',
      ],
      limitations: [
        'CloudLedger never deletes cloud storage resources automatically.',
        'Savings are conditional estimates, not verified realized savings.',
      ],
    },
  };
}

/**
 * Evaluate all rules for a single resource and resolve mutually exclusive overlap:
 * Idle compute takes precedence over rightsizing when both recommend action on
 * the same resource. Only the primary valid recommendation sets includedInSavingsTotal = true.
 */
export function evaluateResourceRules(
  resource,
  observations,
  now = new Date(),
) {
  const raw = [
    evaluateIdleCompute(resource, observations, now),
    evaluateRightsizing(resource, observations, now),
    evaluateUnattachedStorage(resource, observations, now),
  ].filter(Boolean);

  const recommended = raw.filter((r) => r.outcome === 'RECOMMENDED');
  const hasIdle = recommended.some((r) => r.ruleId === 'idle-compute-v1');
  return raw.map((rec) => {
    if (rec.outcome !== 'RECOMMENDED') return rec;
    const isPrimary =
      rec.ruleId === 'idle-compute-v1' ||
      rec.ruleId === 'unattached-storage-v1' ||
      (rec.ruleId === 'compute-rightsizing-v1' && !hasIdle);
    return {
      ...rec,
      includedInSavingsTotal:
        isPrimary &&
        rec.estimatedMonthlySavingsMinor !== null &&
        rec.estimatedMonthlySavingsMinor > 0,
    };
  });
}
