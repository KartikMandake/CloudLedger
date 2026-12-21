import { performance } from 'node:perf_hooks';
import { CloudAccount } from '../models/cloud-account.model.js';
import { CloudResource } from '../models/cloud-resource.model.js';
import { ResourceUtilization } from '../models/resource-utilization.model.js';
import { OptimizationRecommendation } from '../models/optimization-recommendation.model.js';
import { AppError } from '../utils/app-error.js';
import { addDays } from '../utils/analytics-dates.js';
import { sumMinor } from '../utils/analytics-money.js';
import { utcToday } from '../utils/billing.js';
import {
  DEFAULT_RULE_THRESHOLDS,
  evaluateResourceRules,
  isEvidenceFresh,
} from '../utils/optimization.js';

export const EVAL_BATCH_SIZE = 50;
export const MAX_RESOURCES_EVAL = 1000;
const activeOptWorkspaces = new Set();

function serializeRecommendation(
  doc,
  resourceMap = new Map(),
  accountMap = new Map(),
  includeOriginal = false,
) {
  const res = resourceMap.get(String(doc.cloudResourceId));
  const acc = accountMap.get(String(doc.cloudAccountId));
  const out = {
    id: String(doc._id),
    cloudAccountId: String(doc.cloudAccountId),
    accountName: acc?.accountName || 'Account',
    cloudResourceId: String(doc.cloudResourceId),
    resourceName: res?.resourceName || 'Resource',
    externalResourceId: res?.externalResourceId || '',
    resourceType: res?.resourceType || '',
    region: res?.region || '',
    provider: doc.provider,
    ruleId: doc.ruleId,
    ruleVersion: doc.ruleVersion,
    category: doc.category,
    title: doc.title,
    description: doc.description,
    priority: doc.priority,
    estimatedMonthlySavingsMinor: doc.estimatedMonthlySavingsMinor,
    currency: doc.currency,
    estimateSource: doc.estimateSource,
    dataQuality: doc.dataQuality,
    mutuallyExclusiveGroup: doc.mutuallyExclusiveGroup,
    includedInSavingsTotal: Boolean(doc.includedInSavingsTotal),
    latestEvaluationValid: Boolean(doc.latestEvaluationValid),
    latestOutcome: doc.latestOutcome,
    status: doc.status,
    recurredAfterApplied: Boolean(doc.recurredAfterApplied),
    detectedAt: doc.detectedAt,
    lastEvaluatedAt: doc.lastEvaluatedAt,
    acceptedAt: doc.acceptedAt,
    appliedAt: doc.appliedAt,
    dismissedAt: doc.dismissedAt,
    resolutionNote: doc.resolutionNote || '',
    evidence: doc.evidence,
  };
  if (includeOriginal) out.originalEvidence = doc.originalEvidence;
  return out;
}

export async function evaluateWorkspaceOptimizations(
  workspaceId,
  { cloudAccountId = null, resourceIds = null, now = new Date() } = {},
) {
  const wsKey = String(workspaceId);
  if (activeOptWorkspaces.has(wsKey)) {
    throw new AppError(
      'Optimization evaluation is already running for this workspace.',
      409,
      'EVALUATION_BUSY',
    );
  }
  activeOptWorkspaces.add(wsKey);
  const startTotal = performance.now();
  try {
    const resFilter = { workspaceId, archivedAt: null };
    if (cloudAccountId) resFilter.cloudAccountId = cloudAccountId;
    if (resourceIds?.length) resFilter._id = { $in: resourceIds };

    const aggStart = performance.now();
    const resources = await CloudResource.find(resFilter)
      .limit(MAX_RESOURCES_EVAL + 1)
      .lean();
    if (resources.length > MAX_RESOURCES_EVAL) {
      throw new AppError(
        'Too many resources to evaluate in one pass (limit 1000).',
        422,
        'OPTIMIZATION_LIMIT',
      );
    }

    const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
    const lookbackStart = addDays(
      addDays(today, -1),
      -(DEFAULT_RULE_THRESHOLDS.lookbackDays - 1),
    );
    const computeIds = resources
      .filter((r) => r.resourceType === 'COMPUTE_INSTANCE')
      .map((r) => r._id);

    // Single batched query for all utilization rows (no N+1).
    const utilRows = computeIds.length
      ? await ResourceUtilization.find({
          workspaceId,
          cloudResourceId: { $in: computeIds },
          observationDate: { $gte: lookbackStart, $lt: today },
        })
          .sort({ observationDate: 1 })
          .limit(20000)
          .lean()
      : [];
    const aggregationMs = Number((performance.now() - aggStart).toFixed(2));

    const utilByResource = new Map();
    for (const row of utilRows) {
      const key = String(row.cloudResourceId);
      if (!utilByResource.has(key)) utilByResource.set(key, []);
      utilByResource.get(key).push(row);
    }

    const ruleStart = performance.now();
    const existingRecs = resources.length
      ? await OptimizationRecommendation.find({
          workspaceId,
          cloudResourceId: { $in: resources.map((r) => r._id) },
        })
          .select('_id cloudResourceId ruleId status appliedAt')
          .lean()
      : [];
    const existingMap = new Map(
      existingRecs.map((d) => [`${String(d.cloudResourceId)}\0${d.ruleId}`, d]),
    );

    let recommendedCount = 0;
    let createdCount = 0;
    let invalidatedCount = 0;
    const ruleDurationStart = performance.now();
    const pendingWrites = [];

    for (const resource of resources) {
      const obs = utilByResource.get(String(resource._id)) || [];
      const outcomes = evaluateResourceRules(resource, obs, now);
      for (const rec of outcomes) {
        const key = `${String(resource._id)}\0${rec.ruleId}`;
        const existing = existingMap.get(key);
        if (rec.outcome !== 'RECOMMENDED') {
          if (existing) {
            pendingWrites.push({
              type: 'invalidate',
              id: existing._id,
              outcome: rec.outcome,
            });
            invalidatedCount += 1;
          }
          continue;
        }
        recommendedCount += 1;
        pendingWrites.push({
          type: 'upsert',
          resource,
          rec,
          existing,
        });
      }
    }
    const ruleMs = Number((performance.now() - ruleDurationStart).toFixed(2));

    const persistStart = performance.now();
    for (const write of pendingWrites) {
      if (write.type === 'invalidate') {
        await OptimizationRecommendation.updateOne(
          { _id: write.id, workspaceId },
          {
            $set: {
              latestEvaluationValid: false,
              latestOutcome: write.outcome,
              includedInSavingsTotal: false,
              lastEvaluatedAt: now,
            },
          },
        );
      } else {
        const { resource, rec, existing } = write;
        const setFields = {
          ruleVersion: rec.ruleVersion,
          title: rec.title,
          description: rec.description,
          priority: rec.priority,
          evidence: rec.evidence,
          estimatedMonthlySavingsMinor: rec.estimatedMonthlySavingsMinor,
          currency: 'USD',
          estimateSource: rec.estimateSource,
          dataQuality: rec.dataQuality,
          mutuallyExclusiveGroup: rec.mutuallyExclusiveGroup,
          includedInSavingsTotal: Boolean(rec.includedInSavingsTotal),
          latestEvaluationValid: true,
          latestOutcome: 'RECOMMENDED',
          lastEvaluatedAt: now,
        };
        if (existing?.status === 'APPLIED') {
          setFields.recurredAfterApplied = true;
        }
        try {
          const outcome = await OptimizationRecommendation.updateOne(
            {
              workspaceId,
              cloudResourceId: resource._id,
              ruleId: rec.ruleId,
            },
            {
              $setOnInsert: {
                workspaceId,
                cloudAccountId: resource.cloudAccountId,
                cloudResourceId: resource._id,
                provider: resource.provider,
                ruleId: rec.ruleId,
                category: rec.category,
                status: 'OPEN',
                detectedAt: now,
                originalEvidence: rec.evidence,
              },
              $set: setFields,
            },
            { upsert: true },
          );
          if (outcome.upsertedCount > 0) createdCount += 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
        }
      }
    }
    const persistMs = Number((performance.now() - persistStart).toFixed(2));
    void ruleStart;

    return {
      resourcesEvaluated: resources.length,
      observationsEvaluated: utilRows.length,
      recommendationsValid: recommendedCount,
      recommendationsCreated: createdCount,
      recommendationsInvalidated: invalidatedCount,
      aggregationMs,
      ruleMs,
      persistMs,
      totalMs: Number((performance.now() - startTotal).toFixed(2)),
      evaluatedAt: now.toISOString(),
    };
  } finally {
    activeOptWorkspaces.delete(wsKey);
  }
}

export async function evaluateWorkspaceOptimizationsSafe(
  workspaceId,
  { reason = 'resource_sync', cloudAccountId = null, now = new Date() } = {},
) {
  try {
    const result = await evaluateWorkspaceOptimizations(workspaceId, {
      cloudAccountId,
      now,
    });
    console.info(
      JSON.stringify({
        event: 'optimization.evaluation.completed',
        workspaceId: String(workspaceId),
        reason,
        resourcesEvaluated: result.resourcesEvaluated,
        recommendationsCreated: result.recommendationsCreated,
      }),
    );
    return { ok: true, ...result };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'optimization.evaluation.failed',
        workspaceId: String(workspaceId),
        reason,
        code: error instanceof AppError ? error.code : 'OPT_EVAL_FAILED',
      }),
    );
    return {
      ok: false,
      error: error instanceof AppError ? error.code : 'OPT_EVAL_FAILED',
    };
  }
}

export async function listRecommendations(workspaceId, query) {
  const filter = { workspaceId };
  if (query.provider) filter.provider = query.provider;
  if (query.cloudAccountId) filter.cloudAccountId = query.cloudAccountId;
  if (query.category) filter.category = query.category;
  if (query.priority) filter.priority = query.priority;
  if (query.status) filter.status = query.status;
  if (query.validOnly === 'true') filter.latestEvaluationValid = true;

  const dir = query.order === 'asc' ? 1 : -1;
  const sort = {
    savings: { estimatedMonthlySavingsMinor: dir, _id: -1 },
    detectedAt: { detectedAt: dir, _id: -1 },
    category: { category: dir, _id: -1 },
    priority: { detectedAt: -1, _id: -1 },
  }[query.sortBy];

  const [total, rawItems, accounts] = await Promise.all([
    OptimizationRecommendation.countDocuments(filter),
    OptimizationRecommendation.find(filter)
      .sort(sort)
      .skip(query.sortBy === 'priority' ? 0 : (query.page - 1) * query.limit)
      .limit(query.sortBy === 'priority' ? 500 : query.limit)
      .lean(),
    CloudAccount.find({ workspaceId })
      .select('_id accountName provider')
      .limit(1000)
      .lean(),
  ]);

  const PRIORITY_ORDER = { LOW: 1, MEDIUM: 2, HIGH: 3 };
  let rows = rawItems;
  if (query.sortBy === 'priority') {
    rows = [...rawItems]
      .sort(
        (a, b) =>
          dir * (PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]) ||
          (b.estimatedMonthlySavingsMinor || 0) -
            (a.estimatedMonthlySavingsMinor || 0),
      )
      .slice((query.page - 1) * query.limit, query.page * query.limit);
  }

  const resIds = [...new Set(rows.map((r) => r.cloudResourceId))];
  const resources = resIds.length
    ? await CloudResource.find({ workspaceId, _id: { $in: resIds } })
        .select('_id resourceName externalResourceId resourceType region')
        .lean()
    : [];
  const resourceMap = new Map(resources.map((r) => [String(r._id), r]));
  const accountMap = new Map(accounts.map((a) => [String(a._id), a]));

  return {
    items: rows.map((d) =>
      serializeRecommendation(d, resourceMap, accountMap, false),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getRecommendationsSummary(
  workspaceId,
  { now = new Date() } = {},
) {
  const candidates = await OptimizationRecommendation.find({
    workspaceId,
    latestEvaluationValid: true,
    status: { $in: ['OPEN', 'ACCEPTED'] },
  })
    .select(
      'cloudResourceId category priority provider estimatedMonthlySavingsMinor includedInSavingsTotal',
    )
    .lean();

  // Verify live resource existence, non-archived status, and evidence freshness
  // even when scheduled reevaluation has not yet executed.
  const resIds = [...new Set(candidates.map((r) => r.cloudResourceId))];
  const resources = resIds.length
    ? await CloudResource.find({
        workspaceId,
        _id: { $in: resIds },
        archivedAt: null,
      })
        .select('_id observedAt')
        .lean()
    : [];
  const freshIds = new Set(
    resources
      .filter((res) => isEvidenceFresh(res.observedAt, now))
      .map((res) => String(res._id)),
  );
  const validRecs = candidates.filter((r) =>
    freshIds.has(String(r.cloudResourceId)),
  );
  const staleExcludedCount = candidates.length - validRecs.length;

  const appliedCount = await OptimizationRecommendation.countDocuments({
    workspaceId,
    status: 'APPLIED',
  });

  const included = validRecs.filter(
    (r) =>
      r.includedInSavingsTotal &&
      r.estimatedMonthlySavingsMinor !== null &&
      r.estimatedMonthlySavingsMinor > 0,
  );
  const alternativesExcluded = validRecs.filter(
    (r) => !r.includedInSavingsTotal && r.estimatedMonthlySavingsMinor !== null,
  );
  const unquantified = validRecs.filter(
    (r) => r.estimatedMonthlySavingsMinor === null,
  );

  const byCategory = {};
  const byProvider = {};
  const byPriority = {};
  for (const r of validRecs) {
    byCategory[r.category] = (byCategory[r.category] || 0) + 1;
    byProvider[r.provider] = (byProvider[r.provider] || 0) + 1;
    byPriority[r.priority] = (byPriority[r.priority] || 0) + 1;
  }

  return {
    activeCount: validRecs.length,
    quantifiedCount: included.length,
    unquantifiedCount: unquantified.length,
    alternativesExcludedCount: alternativesExcluded.length,
    staleExcludedCount,
    userReportedAppliedCount: appliedCount,
    estimatedMonthlySavingsMinor: sumMinor(
      included.map((r) => r.estimatedMonthlySavingsMinor),
    ),
    savingsDisclaimer:
      'Conditional non-overlapping estimated monthly savings across fresh valid OPEN/ACCEPTED opportunities. Mutually exclusive alternatives and stale evidence are excluded. User-reported APPLIED items do not certify realized savings.',
    byCategory,
    byProvider,
    byPriority,
  };
}

export async function getRecommendationDetail(workspaceId, id) {
  const doc = await OptimizationRecommendation.findOne({
    _id: id,
    workspaceId,
  }).lean();
  if (!doc)
    throw new AppError(
      'Recommendation not found.',
      404,
      'RECOMMENDATION_NOT_FOUND',
    );
  const [resource, account, utilization] = await Promise.all([
    CloudResource.findOne({ _id: doc.cloudResourceId, workspaceId }).lean(),
    CloudAccount.findOne({ _id: doc.cloudAccountId, workspaceId })
      .select('_id accountName provider')
      .lean(),
    ResourceUtilization.find({
      workspaceId,
      cloudResourceId: doc.cloudResourceId,
    })
      .sort({ observationDate: 1 })
      .limit(30)
      .lean(),
  ]);
  const resourceMap = resource
    ? new Map([[String(resource._id), resource]])
    : new Map();
  const accountMap = account
    ? new Map([[String(account._id), account]])
    : new Map();

  return {
    recommendation: serializeRecommendation(doc, resourceMap, accountMap, true),
    resource: resource
      ? {
          id: String(resource._id),
          resourceName: resource.resourceName,
          externalResourceId: resource.externalResourceId,
          resourceType: resource.resourceType,
          service: resource.service,
          region: resource.region,
          configuration: resource.configuration,
          lifecycleState: resource.lifecycleState,
          attachmentState: resource.attachmentState,
          costEstimateSource: resource.costEstimateSource,
          dataSource: resource.dataSource,
          observedAt: resource.observedAt,
        }
      : null,
    utilization: utilization.map((u) => ({
      date: u.dateKey,
      averageCpuUtilizationBps: u.averageCpuUtilizationBps,
      peakCpuUtilizationBps: u.peakCpuUtilizationBps,
      averageMemoryUtilizationBps: u.averageMemoryUtilizationBps,
      peakMemoryUtilizationBps: u.peakMemoryUtilizationBps,
      networkIngressBytes: u.networkIngressBytes,
      networkEgressBytes: u.networkEgressBytes,
      observationCoverage: u.observationCoverage,
    })),
  };
}

export async function updateRecommendationStatus(
  workspaceId,
  userId,
  id,
  input,
  now = new Date(),
) {
  const doc = await OptimizationRecommendation.findOne({
    _id: id,
    workspaceId,
  });
  if (!doc)
    throw new AppError(
      'Recommendation not found.',
      404,
      'RECOMMENDATION_NOT_FOUND',
    );
  const updates = {
    status: input.status,
    updatedBy: userId,
  };
  if (input.note !== undefined) updates.resolutionNote = input.note;
  if (input.status === 'ACCEPTED') updates.acceptedAt = doc.acceptedAt || now;
  if (input.status === 'APPLIED') updates.appliedAt = now;
  if (input.status === 'DISMISSED') updates.dismissedAt = now;
  if (input.status === 'OPEN') {
    updates.recurredAfterApplied = false;
  }

  const updated = await OptimizationRecommendation.findOneAndUpdate(
    { _id: id, workspaceId },
    { $set: updates },
    { returnDocument: 'after' },
  ).lean();
  const [resource, account] = await Promise.all([
    CloudResource.findOne({ _id: updated.cloudResourceId, workspaceId })
      .select('_id resourceName externalResourceId resourceType region')
      .lean(),
    CloudAccount.findOne({ _id: updated.cloudAccountId, workspaceId })
      .select('_id accountName provider')
      .lean(),
  ]);
  return {
    recommendation: serializeRecommendation(
      updated,
      resource ? new Map([[String(resource._id), resource]]) : new Map(),
      account ? new Map([[String(account._id), account]]) : new Map(),
      true,
    ),
  };
}
