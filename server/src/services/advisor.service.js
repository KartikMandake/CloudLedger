import { Budget } from '../models/budget.model.js';
import { BudgetPeriod } from '../models/budget-period.model.js';
import { Anomaly } from '../models/anomaly.model.js';
import { CloudResource } from '../models/cloud-resource.model.js';
import { OptimizationRecommendation } from '../models/optimization-recommendation.model.js';
import { getAnalytics } from './analytics/analytics.service.js';
import { currentMonthKey } from '../utils/budget.js';
import { sumMinor } from '../utils/analytics-money.js';
import { decimalUsd } from '../utils/analytics-money.js';
import { isEvidenceFresh } from '../utils/optimization.js';

const PRIORITY_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 };

async function buildAdvisorSignals(workspaceId, now = new Date()) {
  const activeMonth = currentMonthKey(now);
  const actions = [];

  // 1. Budget risks (Phase 5)
  const budgets = await Budget.find({ workspaceId, archivedAt: null })
    .select('_id name amountMinor scope')
    .limit(100)
    .lean();
  const periods = budgets.length
    ? await BudgetPeriod.find({
        workspaceId,
        budgetId: { $in: budgets.map((b) => b._id) },
        periodKey: activeMonth,
      }).lean()
    : [];
  const periodMap = new Map(periods.map((p) => [String(p.budgetId), p]));

  let totalBudgetVarianceMinor = 0;
  for (const b of budgets) {
    const p = periodMap.get(String(b._id));
    if (!p) continue;
    if (['EXCEEDED', 'REACHED', 'WARNING'].includes(p.status)) {
      const variance = p.overspentAmountMinor || 0;
      totalBudgetVarianceMinor += variance;
      actions.push({
        id: `budget:${b._id}`,
        category: 'BUDGET_RISK',
        priority:
          p.status === 'EXCEEDED' || p.status === 'REACHED' ? 'HIGH' : 'MEDIUM',
        title: `${b.name} is ${p.status}`,
        explanation: `Observed MTD spend is $${decimalUsd(p.observedAmountMinor || 0)} against a $${decimalUsd(p.amountMinor)} limit (${((p.utilizationBps || 0) / 100).toFixed(2)}%).`,
        impactType: 'budgetVariance',
        impactMinor: variance > 0 ? variance : null,
        suggestedAction:
          'Review contributing services and determine whether spending reflects planned growth or needs adjustment.',
        targetUrl: `/budgets/${b._id}`,
        limitations:
          'Includes partial current UTC day; overlapping budgets are tracked independently.',
      });
    } else if (
      p.forecastRisk === 'PROJECTED_EXCEEDED' &&
      p.forecastVarianceMinor > 0
    ) {
      actions.push({
        id: `budget-forecast:${b._id}`,
        category: 'BUDGET_RISK',
        priority: 'MEDIUM',
        title: `${b.name} projected to exceed limit`,
        explanation: `Current run-rate forecast projects $${decimalUsd(p.forecastAmountMinor)} (+$${decimalUsd(p.forecastVarianceMinor)} above $${decimalUsd(p.amountMinor)} limit).`,
        impactType: 'budgetVariance',
        impactMinor: p.forecastVarianceMinor,
        suggestedAction:
          'Inspect recent daily spend trends before month-end to confirm expected trajectory.',
        targetUrl: `/budgets/${b._id}`,
        limitations:
          'Forecast uses recent 7 completed UTC days; not a guaranteed month-end bill.',
      });
    }
  }

  // 2. Unresolved valid anomalies (Phase 6)
  const openAnomalies = await Anomaly.find({
    workspaceId,
    status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
    latestDetectionValid: true,
  })
    .sort({ excessHalfCents: -1 })
    .limit(50)
    .lean();

  const totalAnomalyExcessMinor = sumMinor(
    openAnomalies.map((a) => a.excessAmountMinor),
  );
  for (const a of openAnomalies.slice(0, 10)) {
    actions.push({
      id: `anomaly:${a._id}`,
      category: 'SPEND_ANOMALY',
      priority:
        a.severity === 'CRITICAL' || a.severity === 'HIGH'
          ? 'HIGH'
          : a.severity === 'MEDIUM'
            ? 'MEDIUM'
            : 'LOW',
      title: `${a.provider} ${a.service} spike on ${a.dateKey}`,
      explanation: `Recorded $${decimalUsd(a.actualAmountMinor)} vs $${decimalUsd(a.expectedAmountMinor)} median baseline (+$${decimalUsd(a.excessAmountMinor)}).`,
      impactType: 'anomalyExcess',
      impactMinor: a.excessAmountMinor,
      suggestedAction:
        'Investigate regional and project contribution evidence before marking resolved.',
      targetUrl: `/anomalies/${a._id}`,
      limitations:
        'Statistical deviation estimate only; does not establish operational root cause.',
    });
  }

  // 3. Valid open/accepted resource optimizations (Phase 7, non-overlapping, fresh evidence)
  const recCandidates = await OptimizationRecommendation.find({
    workspaceId,
    status: { $in: ['OPEN', 'ACCEPTED'] },
    latestEvaluationValid: true,
  })
    .sort({ estimatedMonthlySavingsMinor: -1 })
    .limit(50)
    .lean();
  const recResourceIds = [
    ...new Set(recCandidates.map((r) => r.cloudResourceId)),
  ];
  const freshResources = recResourceIds.length
    ? await CloudResource.find({
        workspaceId,
        _id: { $in: recResourceIds },
        archivedAt: null,
      })
        .select('_id observedAt')
        .lean()
    : [];
  const freshResourceIds = new Set(
    freshResources
      .filter((res) => isEvidenceFresh(res.observedAt, now))
      .map((res) => String(res._id)),
  );
  const validRecs = recCandidates.filter((r) =>
    freshResourceIds.has(String(r.cloudResourceId)),
  );

  const includedRecs = validRecs.filter(
    (r) => r.includedInSavingsTotal && r.estimatedMonthlySavingsMinor > 0,
  );
  const totalEstimatedSavingsMinor = sumMinor(
    includedRecs.map((r) => r.estimatedMonthlySavingsMinor),
  );
  for (const r of validRecs.slice(0, 10)) {
    actions.push({
      id: `rec:${r._id}`,
      category:
        r.dataQuality === 'REVIEW_ONLY'
          ? 'DATA_QUALITY'
          : 'RESOURCE_OPTIMIZATION',
      priority: r.priority,
      title: r.title,
      explanation: r.description,
      impactType: 'estimatedMonthlySavings',
      impactMinor: r.includedInSavingsTotal
        ? r.estimatedMonthlySavingsMinor
        : null,
      suggestedAction:
        r.evidence?.suggestedAction || 'Review resource details.',
      targetUrl: `/recommendations/${r._id}`,
      limitations: r.includedInSavingsTotal
        ? 'Conditional recurring estimate; not verified realized savings.'
        : 'Review-only or mutually exclusive alternative excluded from aggregate savings.',
    });
  }

  // 4. Cost allocation coverage for project/team tags (Phase 4)
  let unallocatedProjectMinor = 0;
  try {
    const projectAnalytics = await getAnalytics(
      workspaceId,
      {
        preset: 'last30',
        excludeArchived: 'false',
        granularity: 'daily',
        groupBy: 'project',
        trendGroupBy: 'provider',
        topN: 20,
        page: 1,
        limit: 25,
        sortBy: 'amount',
        order: 'desc',
        kind: 'breakdown',
      },
      'breakdown',
      now,
    );
    const unallocRow = (
      projectAnalytics.breakdowns?.project?.table?.items || []
    ).find((row) => row.key === null);
    if (unallocRow && unallocRow.amountMinor > 0) {
      unallocatedProjectMinor = unallocRow.amountMinor;
      actions.push({
        id: 'allocation:project-unallocated',
        category: 'COST_ALLOCATION',
        priority: unallocRow.contributionBps >= 2000 ? 'HIGH' : 'MEDIUM',
        title: 'Untagged project expenditure detected',
        explanation: `$${decimalUsd(unallocRow.amountMinor)} (${((unallocRow.contributionBps || 0) / 100).toFixed(2)}%) in the last 30 UTC days lacks a project tag.`,
        impactType: 'unallocatedSpend',
        impactMinor: unallocRow.amountMinor,
        suggestedAction:
          'Review unallocated records in Cost Explorer and enforce project/team tagging standards.',
        targetUrl: '/analytics/investigate?preset=last30&projectMissing=true',
        limitations:
          'Reflects observed billing ledger tags; does not assign costs automatically.',
      });
    }
  } catch {
    // Non-fatal: omit allocation finding if analytics exceeds query bounds.
  }

  // Rank deterministically: priority desc, then impactMinor desc, then category.
  actions.sort(
    (a, b) =>
      PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] ||
      (b.impactMinor || 0) - (a.impactMinor || 0) ||
      a.category.localeCompare(b.category),
  );

  return {
    actions,
    impacts: {
      budgetVarianceMinor: totalBudgetVarianceMinor,
      anomalyExcessMinor: totalAnomalyExcessMinor,
      estimatedMonthlySavingsMinor: totalEstimatedSavingsMinor,
      unallocatedSpendMinor: unallocatedProjectMinor,
      disclaimer:
        'Each monetary impact represents a distinct financial concept and is intentionally NOT combined into a single total.',
    },
    generatedAt: now.toISOString(),
  };
}

export async function getAdvisorSummary(workspaceId, now = new Date()) {
  const { actions, impacts, generatedAt } = await buildAdvisorSignals(
    workspaceId,
    now,
  );
  const byCategory = {};
  const byPriority = {};
  for (const item of actions) {
    byCategory[item.category] = (byCategory[item.category] || 0) + 1;
    byPriority[item.priority] = (byPriority[item.priority] || 0) + 1;
  }
  return {
    actionCount: actions.length,
    byCategory,
    byPriority,
    impacts,
    generatedAt,
    mode: 'deterministic-read-only',
  };
}

export async function getAdvisorActions(workspaceId, query, now = new Date()) {
  const { actions, impacts, generatedAt } = await buildAdvisorSignals(
    workspaceId,
    now,
  );
  const filtered = query.category
    ? actions.filter((a) => a.category === query.category)
    : actions;
  return {
    items: filtered.slice(0, query.limit),
    total: filtered.length,
    impacts,
    generatedAt,
    mode: 'deterministic-read-only',
  };
}
