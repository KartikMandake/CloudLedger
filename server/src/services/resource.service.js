import { CloudAccount } from '../models/cloud-account.model.js';
import { CloudResource } from '../models/cloud-resource.model.js';
import { ResourceUtilization } from '../models/resource-utilization.model.js';
import { requireAccount } from './cloud-account.service.js';
import { generateDemoResourcesForAccount } from './providers/resource-demo.adapter.js';
import { evaluateWorkspaceOptimizationsSafe } from './optimization.service.js';
import { AppError } from '../utils/app-error.js';
import { utcToday } from '../utils/billing.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeResource(doc, accountMap = new Map(), utilDays = 0) {
  const account = accountMap.get(String(doc.cloudAccountId));
  return {
    id: String(doc._id),
    cloudAccountId: String(doc.cloudAccountId),
    accountName: account?.accountName || 'Account',
    externalResourceId: doc.externalResourceId,
    provider: doc.provider,
    resourceType: doc.resourceType,
    service: doc.service,
    resourceName: doc.resourceName,
    region: doc.region,
    availabilityZone: doc.availabilityZone || '',
    configuration: doc.configuration,
    lifecycleState: doc.lifecycleState,
    attachmentState: doc.attachmentState,
    unattachedSince: doc.unattachedSince,
    project: doc.project || '',
    team: doc.team || '',
    environment: doc.environment || '',
    currentMonthlyCostMinor: doc.currentMonthlyCostMinor,
    computeComponentCostMinor: doc.computeComponentCostMinor,
    currency: doc.currency,
    costEstimateSource: doc.costEstimateSource,
    dataSource: doc.dataSource,
    observedAt: doc.observedAt,
    archivedAt: doc.archivedAt,
    utilizationDaysObserved: utilDays,
  };
}

export async function initializeDemoResources(workspaceId, now = new Date()) {
  const accounts = await CloudAccount.find({
    workspaceId,
    sourceType: 'DEMO',
    status: { $ne: 'ARCHIVED' },
  }).lean();
  if (!accounts.length) {
    throw new AppError(
      'Initialize demo cloud accounts first on Cloud Accounts before loading demo resources.',
      400,
      'DEMO_ACCOUNTS_REQUIRED',
    );
  }

  let resourcesUpserted = 0;
  let observationsUpserted = 0;
  for (const account of accounts) {
    const items = generateDemoResourcesForAccount(account, now);
    for (const item of items) {
      const { utilization, ...resourceFields } = item;
      const resource = await CloudResource.findOneAndUpdate(
        {
          workspaceId,
          cloudAccountId: account._id,
          externalResourceId: item.externalResourceId,
        },
        {
          $set: {
            ...resourceFields,
            provider: account.provider,
            observedAt: now,
          },
          $setOnInsert: {
            workspaceId,
            cloudAccountId: account._id,
            externalResourceId: item.externalResourceId,
          },
        },
        { upsert: true, returnDocument: 'after' },
      );
      resourcesUpserted += 1;

      for (const obs of utilization) {
        const res = await ResourceUtilization.updateOne(
          {
            workspaceId,
            cloudResourceId: resource._id,
            observationDate: obs.observationDate,
          },
          {
            $set: obs,
            $setOnInsert: {
              workspaceId,
              cloudResourceId: resource._id,
              observationDate: obs.observationDate,
            },
          },
          { upsert: true },
        );
        if (res.upsertedCount > 0) observationsUpserted += 1;
      }
    }
  }

  const evaluation = await evaluateWorkspaceOptimizationsSafe(workspaceId, {
    reason: 'demo_resources_initialize',
    now,
  });

  return {
    accountsProcessed: accounts.length,
    resourcesUpserted,
    observationsUpserted,
    evaluation,
  };
}

export async function importResourcesAndUtilization(
  workspaceId,
  input,
  now = new Date(),
) {
  const account = await requireAccount(workspaceId, input.cloudAccountId, {
    active: true,
  });
  let resourcesUpserted = 0;
  let observationsUpserted = 0;
  const resourceIdByExternal = new Map();

  for (const r of input.resources || []) {
    const doc = await CloudResource.findOneAndUpdate(
      {
        workspaceId,
        cloudAccountId: account._id,
        externalResourceId: r.externalResourceId,
      },
      {
        $set: {
          resourceType: r.resourceType,
          service: r.service,
          resourceName: r.resourceName,
          region: r.region,
          availabilityZone: r.availabilityZone || '',
          configuration: r.configuration || {},
          lifecycleState: r.lifecycleState,
          attachmentState: r.attachmentState,
          unattachedSince: r.unattachedSince
            ? new Date(`${r.unattachedSince}T00:00:00.000Z`)
            : null,
          project: r.project || '',
          team: r.team || '',
          environment: r.environment || '',
          currentMonthlyCostMinor: r.currentMonthlyCostMinor ?? null,
          computeComponentCostMinor: r.computeComponentCostMinor ?? null,
          currency: 'USD',
          costEstimateSource:
            r.currentMonthlyCostMinor != null ? 'IMPORTED' : 'UNAVAILABLE',
          dataSource: 'CSV_IMPORT',
          observedAt: now,
        },
        $setOnInsert: {
          workspaceId,
          cloudAccountId: account._id,
          externalResourceId: r.externalResourceId,
          provider: account.provider,
        },
      },
      { upsert: true, returnDocument: 'after' },
    );
    resourceIdByExternal.set(r.externalResourceId, doc._id);
    resourcesUpserted += 1;
  }

  for (const u of input.utilization || []) {
    let resourceId = resourceIdByExternal.get(u.externalResourceId);
    if (!resourceId) {
      const found = await CloudResource.findOne({
        workspaceId,
        cloudAccountId: account._id,
        externalResourceId: u.externalResourceId,
      })
        .select('_id')
        .lean();
      if (!found) continue;
      resourceId = found._id;
      resourceIdByExternal.set(u.externalResourceId, resourceId);
    }
    const obsDate = new Date(`${u.date}T00:00:00.000Z`);
    const hasMem =
      u.averageMemoryUtilizationBps != null &&
      u.peakMemoryUtilizationBps != null;
    const hasNet =
      u.networkIngressBytes != null && u.networkEgressBytes != null;
    const coverage = !hasMem
      ? 'MISSING_MEMORY'
      : !hasNet
        ? 'NO_NETWORK'
        : 'COMPLETE';
    await ResourceUtilization.updateOne(
      { workspaceId, cloudResourceId: resourceId, observationDate: obsDate },
      {
        $set: {
          dateKey: utcToday(obsDate),
          averageCpuUtilizationBps: u.averageCpuUtilizationBps ?? null,
          peakCpuUtilizationBps: u.peakCpuUtilizationBps ?? null,
          averageMemoryUtilizationBps: u.averageMemoryUtilizationBps ?? null,
          peakMemoryUtilizationBps: u.peakMemoryUtilizationBps ?? null,
          networkIngressBytes: u.networkIngressBytes ?? null,
          networkEgressBytes: u.networkEgressBytes ?? null,
          observationCoverage: coverage,
          source: 'CSV_IMPORT',
        },
        $setOnInsert: {
          workspaceId,
          cloudResourceId: resourceId,
          observationDate: obsDate,
        },
      },
      { upsert: true },
    );
    observationsUpserted += 1;
  }

  const evaluation = await evaluateWorkspaceOptimizationsSafe(workspaceId, {
    reason: 'resource_import',
    cloudAccountId: account._id,
    now,
  });

  return { resourcesUpserted, observationsUpserted, evaluation };
}

export async function listResources(workspaceId, query) {
  const filter = { workspaceId, archivedAt: null };
  if (query.provider) filter.provider = query.provider;
  if (query.cloudAccountId) filter.cloudAccountId = query.cloudAccountId;
  if (query.resourceType) filter.resourceType = query.resourceType;
  if (query.lifecycleState) filter.lifecycleState = query.lifecycleState;
  if (query.attachmentState) filter.attachmentState = query.attachmentState;
  if (query.search) {
    filter.$or = [
      { resourceName: { $regex: escapeRegex(query.search), $options: 'i' } },
      {
        externalResourceId: {
          $regex: escapeRegex(query.search),
          $options: 'i',
        },
      },
    ];
  }

  const [total, items, accounts] = await Promise.all([
    CloudResource.countDocuments(filter),
    CloudResource.find(filter)
      .sort({ provider: 1, resourceName: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    CloudAccount.find({ workspaceId })
      .select('_id accountName provider status')
      .limit(1000)
      .lean(),
  ]);

  const counts = items.length
    ? await ResourceUtilization.aggregate([
        {
          $match: {
            workspaceId,
            cloudResourceId: { $in: items.map((i) => i._id) },
          },
        },
        { $group: { _id: '$cloudResourceId', days: { $sum: 1 } } },
      ])
    : [];
  const utilMap = new Map(counts.map((c) => [String(c._id), c.days]));
  const accountMap = new Map(accounts.map((a) => [String(a._id), a]));

  return {
    items: items.map((d) =>
      serializeResource(d, accountMap, utilMap.get(String(d._id)) || 0),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
    accounts: accounts.map((a) => ({
      id: String(a._id),
      name: a.accountName,
      provider: a.provider,
      status: a.status,
    })),
  };
}

export async function getResourceDetail(workspaceId, resourceId) {
  const doc = await CloudResource.findOne({
    _id: resourceId,
    workspaceId,
  }).lean();
  if (!doc)
    throw new AppError('Resource not found.', 404, 'RESOURCE_NOT_FOUND');
  const [account, utilDays] = await Promise.all([
    CloudAccount.findOne({ _id: doc.cloudAccountId, workspaceId })
      .select('_id accountName provider')
      .lean(),
    ResourceUtilization.countDocuments({
      workspaceId,
      cloudResourceId: doc._id,
    }),
  ]);
  return {
    resource: serializeResource(
      doc,
      account ? new Map([[String(account._id), account]]) : new Map(),
      utilDays,
    ),
  };
}

export async function getResourceUtilization(workspaceId, resourceId, query) {
  const exists = await CloudResource.findOne({
    _id: resourceId,
    workspaceId,
  })
    .select('_id resourceName')
    .lean();
  if (!exists)
    throw new AppError('Resource not found.', 404, 'RESOURCE_NOT_FOUND');
  const rows = await ResourceUtilization.find({
    workspaceId,
    cloudResourceId: exists._id,
  })
    .sort({ observationDate: -1 })
    .limit(query.days)
    .lean();
  return {
    items: rows.reverse().map((u) => ({
      date: u.dateKey,
      averageCpuUtilizationBps: u.averageCpuUtilizationBps,
      peakCpuUtilizationBps: u.peakCpuUtilizationBps,
      averageMemoryUtilizationBps: u.averageMemoryUtilizationBps,
      peakMemoryUtilizationBps: u.peakMemoryUtilizationBps,
      networkIngressBytes: u.networkIngressBytes,
      networkEgressBytes: u.networkEgressBytes,
      observationCoverage: u.observationCoverage,
      source: u.source,
    })),
  };
}
