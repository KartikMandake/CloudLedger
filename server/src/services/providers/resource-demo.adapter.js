import { addDays } from '../../utils/analytics-dates.js';
import { utcToday } from '../../utils/billing.js';

const MIB = 1024 * 1024;

function buildDailySeries(daysBack, builder, now = new Date()) {
  const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
  const rows = [];
  for (let offset = daysBack; offset >= 1; offset -= 1) {
    const date = addDays(today, -offset);
    const point = builder(offset, date);
    if (point) {
      rows.push({
        observationDate: date,
        dateKey: utcToday(date),
        ...point,
      });
    }
  }
  return rows;
}

/**
 * Deterministic multi-cloud inventory & utilization fixtures demonstrating all
 * 8 required scenarios without altering the existing 2,520-record billing ledger.
 */
export function generateDemoResourcesForAccount(account, now = new Date()) {
  const observedAt = new Date(now);
  const p = account.provider;
  const region = { AWS: 'us-east-1', AZURE: 'eastus', GCP: 'us-central1' }[p];
  const computeService = {
    AWS: 'EC2',
    AZURE: 'Virtual Machines',
    GCP: 'Compute Engine',
  }[p];
  const storageService = {
    AWS: 'EBS',
    AZURE: 'Managed Disks',
    GCP: 'Persistent Disk',
  }[p];
  const skus = {
    AWS: {
      small: 'm6i.large',
      med: 'm6i.xlarge',
      big: 'm6i.2xlarge',
      medCost: 14000,
      bigCost: 28000,
    },
    AZURE: {
      small: 'Standard_D2s_v5',
      med: 'Standard_D4s_v5',
      big: 'Standard_D8s_v5',
      medCost: 14400,
      bigCost: 28800,
    },
    GCP: {
      small: 'n2-standard-2',
      med: 'n2-standard-4',
      big: 'n2-standard-8',
      medCost: 14200,
      bigCost: 28400,
    },
  }[p];
  const prefix = p.toLowerCase();

  const resources = [
    // 1. Healthy compute instance (should NOT trigger optimization)
    {
      externalResourceId: `${prefix}-demo-healthy-01`,
      resourceType: 'COMPUTE_INSTANCE',
      service: computeService,
      resourceName: `${p} API Node 01`,
      region,
      configuration: { instanceType: skus.med, vcpu: 4, memoryMiB: 16384 },
      lifecycleState: 'RUNNING',
      attachmentState: 'NOT_APPLICABLE',
      project: 'core',
      team: 'platform',
      environment: 'production',
      currentMonthlyCostMinor: skus.medCost,
      computeComponentCostMinor: skus.medCost,
      costEstimateSource: 'SIMULATED_CATALOG',
      dataSource: 'DEMO',
      observedAt,
      utilization: buildDailySeries(
        14,
        (off) => ({
          averageCpuUtilizationBps: 5200 + (off % 5) * 180,
          peakCpuUtilizationBps: 7800 + (off % 4) * 150,
          averageMemoryUtilizationBps: 6100 + (off % 3) * 200,
          peakMemoryUtilizationBps: 7900 + (off % 3) * 120,
          networkIngressBytes: 420 * MIB,
          networkEgressBytes: 510 * MIB,
          observationCoverage: 'COMPLETE',
          source: 'DEMO',
        }),
        now,
      ),
    },
    // 2. Low-utilization rightsizing candidate (with memory metrics)
    {
      externalResourceId: `${prefix}-demo-rightsize-01`,
      resourceType: 'COMPUTE_INSTANCE',
      service: computeService,
      resourceName: `${p} Worker Large 01`,
      region,
      configuration: { instanceType: skus.big, vcpu: 8, memoryMiB: 32768 },
      lifecycleState: 'RUNNING',
      attachmentState: 'NOT_APPLICABLE',
      project: 'atlas',
      team: 'data',
      environment: 'staging',
      currentMonthlyCostMinor: skus.bigCost,
      computeComponentCostMinor: skus.bigCost,
      costEstimateSource: 'SIMULATED_CATALOG',
      dataSource: 'DEMO',
      observedAt,
      utilization: buildDailySeries(
        14,
        (off) => ({
          averageCpuUtilizationBps: 1100 + (off % 4) * 90,
          peakCpuUtilizationBps: 2100 + (off % 3) * 120,
          averageMemoryUtilizationBps: 1800 + (off % 4) * 80,
          peakMemoryUtilizationBps: 2900 + (off % 3) * 100,
          networkIngressBytes: 120 * MIB,
          networkEgressBytes: 90 * MIB,
          observationCoverage: 'COMPLETE',
          source: 'DEMO',
        }),
        now,
      ),
    },
    // 3. Idle compute instance (separable compute cost; overlaps with rightsizing!)
    {
      externalResourceId: `${prefix}-demo-idle-01`,
      resourceType: 'COMPUTE_INSTANCE',
      service: computeService,
      resourceName: `${p} Legacy Runner 01`,
      region,
      configuration: { instanceType: skus.med, vcpu: 4, memoryMiB: 16384 },
      lifecycleState: 'RUNNING',
      attachmentState: 'NOT_APPLICABLE',
      project: 'orion',
      team: 'platform',
      environment: 'development',
      currentMonthlyCostMinor: skus.medCost + 1500, // includes $15 residual storage
      computeComponentCostMinor: skus.medCost, // separable compute cost
      costEstimateSource: 'SIMULATED_CATALOG',
      dataSource: 'DEMO',
      observedAt,
      utilization: buildDailySeries(
        14,
        (off) => ({
          averageCpuUtilizationBps: 120 + (off % 3) * 25,
          peakCpuUtilizationBps: 380 + (off % 4) * 40,
          averageMemoryUtilizationBps: 900 + (off % 2) * 100,
          peakMemoryUtilizationBps: 1400 + (off % 2) * 100,
          networkIngressBytes: 2 * MIB,
          networkEgressBytes: 3 * MIB,
          observationCoverage: 'COMPLETE',
          source: 'DEMO',
        }),
        now,
      ),
    },
    // 4. Unattached storage (sustained >= 7d)
    {
      externalResourceId: `${prefix}-demo-unattached-vol-01`,
      resourceType: 'BLOCK_STORAGE',
      service: storageService,
      resourceName: `${p} Orphan Volume 01`,
      region,
      configuration: { sizeGiB: 500, volumeType: 'ssd-gp3' },
      lifecycleState: 'AVAILABLE',
      attachmentState: 'UNATTACHED',
      unattachedSince: addDays(new Date(`${utcToday(now)}T00:00:00.000Z`), -18),
      project: 'orion',
      team: 'infra',
      environment: 'staging',
      currentMonthlyCostMinor: 4000,
      computeComponentCostMinor: null,
      costEstimateSource: 'SIMULATED_CATALOG',
      dataSource: 'DEMO',
      observedAt,
      utilization: [],
    },
    // 5. Attached storage (should NOT trigger)
    {
      externalResourceId: `${prefix}-demo-attached-vol-01`,
      resourceType: 'BLOCK_STORAGE',
      service: storageService,
      resourceName: `${p} Active DB Volume 01`,
      region,
      configuration: { sizeGiB: 250, volumeType: 'ssd-gp3' },
      lifecycleState: 'IN_USE',
      attachmentState: 'ATTACHED',
      unattachedSince: null,
      project: 'core',
      team: 'platform',
      environment: 'production',
      currentMonthlyCostMinor: 2500,
      computeComponentCostMinor: null,
      costEstimateSource: 'SIMULATED_CATALOG',
      dataSource: 'DEMO',
      observedAt,
      utilization: [],
    },
  ];

  // Add edge-case scenarios on AWS so every required state is represented without bloat.
  if (p === 'AWS') {
    resources.push(
      // 6. Missing memory metrics (review-only rightsizing)
      {
        externalResourceId: 'aws-demo-nomem-01',
        resourceType: 'COMPUTE_INSTANCE',
        service: 'EC2',
        resourceName: 'AWS No-Memory Node 01',
        region,
        configuration: {
          instanceType: 'm6i.xlarge',
          vcpu: 4,
          memoryMiB: 16384,
        },
        lifecycleState: 'RUNNING',
        attachmentState: 'NOT_APPLICABLE',
        project: 'atlas',
        team: 'platform',
        environment: 'staging',
        currentMonthlyCostMinor: 14000,
        computeComponentCostMinor: 14000,
        costEstimateSource: 'SIMULATED_CATALOG',
        dataSource: 'DEMO',
        observedAt,
        utilization: buildDailySeries(
          14,
          (off) => ({
            averageCpuUtilizationBps: 1400 + (off % 3) * 80,
            peakCpuUtilizationBps: 2800 + (off % 2) * 100,
            averageMemoryUtilizationBps: null,
            peakMemoryUtilizationBps: null,
            networkIngressBytes: 85 * MIB,
            networkEgressBytes: 95 * MIB,
            observationCoverage: 'MISSING_MEMORY',
            source: 'DEMO',
          }),
          now,
        ),
      },
      // 7. Incomplete utilization history (only 6 days -> insufficient data)
      {
        externalResourceId: 'aws-demo-incomplete-01',
        resourceType: 'COMPUTE_INSTANCE',
        service: 'EC2',
        resourceName: 'AWS Partial Telemetry 01',
        region,
        configuration: { instanceType: 'm6i.large', vcpu: 2, memoryMiB: 8192 },
        lifecycleState: 'RUNNING',
        attachmentState: 'NOT_APPLICABLE',
        project: 'core',
        team: 'platform',
        environment: 'development',
        currentMonthlyCostMinor: 7000,
        computeComponentCostMinor: 7000,
        costEstimateSource: 'SIMULATED_CATALOG',
        dataSource: 'DEMO',
        observedAt,
        utilization: buildDailySeries(
          6,
          () => ({
            averageCpuUtilizationBps: 300,
            peakCpuUtilizationBps: 600,
            averageMemoryUtilizationBps: 1200,
            peakMemoryUtilizationBps: 1800,
            networkIngressBytes: 1 * MIB,
            networkEgressBytes: 1 * MIB,
            observationCoverage: 'PARTIAL',
            source: 'DEMO',
          }),
          now,
        ),
      },
      // 8. Resource without cost estimate (unattached storage, unknown duration & cost)
      {
        externalResourceId: 'aws-demo-nocost-vol-01',
        resourceType: 'BLOCK_STORAGE',
        service: 'EBS',
        resourceName: 'AWS Unpriced Volume 01',
        region,
        configuration: { sizeGiB: 100, volumeType: 'gp2' },
        lifecycleState: 'AVAILABLE',
        attachmentState: 'UNATTACHED',
        unattachedSince: null,
        project: '',
        team: '',
        environment: '',
        currentMonthlyCostMinor: null,
        computeComponentCostMinor: null,
        costEstimateSource: 'UNAVAILABLE',
        dataSource: 'DEMO',
        observedAt,
        utilization: [],
      },
    );
  }

  return resources;
}
