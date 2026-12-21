import { CloudAccount } from '../models/cloud-account.model.js';
import { CloudResource } from '../models/cloud-resource.model.js';
import { Budget } from '../models/budget.model.js';
import { BudgetAlert } from '../models/budget-alert.model.js';
import { Anomaly } from '../models/anomaly.model.js';
import { OptimizationRecommendation } from '../models/optimization-recommendation.model.js';
import { getAnalytics } from './analytics/analytics.service.js';
import { listBudgets } from './budget.service.js';
import { evaluateBudgets } from './budget-evaluation.service.js';
import { getAnomalySummary } from './anomaly.service.js';
import { getRecommendationsSummary } from './optimization.service.js';
import { getAdvisorActions } from './advisor.service.js';
import { currentMonthKey } from '../utils/budget.js';
import { isEvidenceFresh } from '../utils/optimization.js';

const BUDGET_ATTENTION_RANK = {
  EXCEEDED: 5,
  REACHED: 4,
  WARNING: 3,
  ON_TRACK: 1,
  NO_DATA: 0,
};

function unwrap(settled, fallback = null) {
  if (settled.status === 'fulfilled') {
    return { available: true, data: settled.value, error: null };
  }
  return {
    available: false,
    data: fallback,
    error: settled.reason?.code || 'MODULE_UNAVAILABLE',
  };
}

export async function getDashboardOverview(workspaceId, now = new Date()) {
  const accounts = await CloudAccount.find({ workspaceId })
    .select('_id accountName provider sourceType status')
    .limit(1000)
    .lean();

  const [resourceCount, unreadAlerts, budgetCount, anomalyCount] =
    await Promise.all([
      CloudResource.countDocuments({ workspaceId, archivedAt: null }),
      BudgetAlert.countDocuments({ workspaceId, readAt: null }),
      Budget.countDocuments({ workspaceId, archivedAt: null }),
      Anomaly.countDocuments({
        workspaceId,
        latestDetectionValid: true,
        status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
      }),
    ]);

  const demoAccountsCount = accounts.filter(
    (a) => a.sourceType === 'DEMO' && a.status !== 'ARCHIVED',
  ).length;
  const csvAccountsCount = accounts.filter(
    (a) => a.sourceType === 'CSV' && a.status !== 'ARCHIVED',
  ).length;

  const isEmptyWorkspace = accounts.length === 0;
  const workspaceSummary = {
    accountCount: accounts.length,
    demoAccountsCount,
    csvAccountsCount,
    resourceCount,
    budgetCount,
    openAnomalyCount: anomalyCount,
    unreadAlerts,
    isEmpty: isEmptyWorkspace,
    hasDemoData: accounts.some((a) => a.sourceType === 'DEMO'),
    hasImportedData: accounts.some((a) => a.sourceType === 'CSV'),
  };

  if (isEmptyWorkspace) {
    return {
      asOf: now.toISOString(),
      currency: 'USD',
      timezone: 'UTC',
      activeMonth: currentMonthKey(now),
      workspaceSummary,
      spendingSummary: null,
      spendingTrend: null,
      providerBreakdown: null,
      topServices: null,
      forecastSummary: null,
      budgetHealth: null,
      anomalySummary: null,
      optimizationSummary: null,
      advisorActions: null,
      dataCoverage: {
        currentDayMayBePartial: true,
        note: 'No cloud accounts configured yet. Initialize the simulated demo workspace or add a cloud account to begin.',
      },
      dataSourceSummary: {
        containsDemo: false,
        containsImported: false,
        label: 'No billing sources connected',
      },
      modules: {
        analytics: { available: true, error: null },
        forecast: { available: true, error: null },
        budgets: { available: true, error: null },
        anomalies: { available: true, error: null },
        optimization: { available: true, error: null },
        advisor: { available: true, error: null },
      },
    };
  }

  const baseAnalyticsQuery = {
    preset: 'currentMonth',
    excludeArchived: 'false',
    granularity: 'daily',
    groupBy: 'service',
    trendGroupBy: 'provider',
    topN: 5,
    page: 1,
    limit: 5,
    sortBy: 'amount',
    order: 'desc',
    kind: 'breakdown',
  };

  const [
    mtdRes,
    trendRes,
    forecastRes,
    budgetsRes,
    anomSummaryRes,
    anomListRes,
    optSummaryRes,
    optListRes,
    advisorRes,
  ] = await Promise.allSettled([
    getAnalytics(workspaceId, baseAnalyticsQuery, 'explorer', now),
    getAnalytics(
      workspaceId,
      { ...baseAnalyticsQuery, preset: 'last30' },
      'trends',
      now,
    ),
    getAnalytics(workspaceId, baseAnalyticsQuery, 'forecast', now),
    listBudgets(
      workspaceId,
      {
        page: 1,
        limit: 50,
        search: '',
        status: 'ALL',
        includeArchived: 'false',
      },
      now,
    ),
    getAnomalySummary(workspaceId, { validOnly: 'true' }),
    Anomaly.find({
      workspaceId,
      latestDetectionValid: true,
      status: { $in: ['OPEN', 'ACKNOWLEDGED'] },
    })
      .sort({ excessHalfCents: -1, _id: -1 })
      .limit(5)
      .select(
        'provider service dateKey excessAmountMinor severity status cloudAccountId',
      )
      .lean(),
    getRecommendationsSummary(workspaceId, { now }),
    OptimizationRecommendation.find({
      workspaceId,
      latestEvaluationValid: true,
      status: { $in: ['OPEN', 'ACCEPTED'] },
    })
      .sort({ estimatedMonthlySavingsMinor: -1, _id: -1 })
      .limit(20)
      .select(
        'cloudResourceId provider category priority title estimatedMonthlySavingsMinor includedInSavingsTotal status',
      )
      .lean(),
    getAdvisorActions(workspaceId, { limit: 6 }, now),
  ]);

  const mtd = unwrap(mtdRes);
  const trend = unwrap(trendRes);
  const forecast = unwrap(forecastRes);
  const budgets = unwrap(budgetsRes);
  const anomSum = unwrap(anomSummaryRes);
  const anomList = unwrap(anomListRes);
  const optSum = unwrap(optSummaryRes);
  const optList = unwrap(optListRes);
  const advisor = unwrap(advisorRes);

  // Filter live freshness for top recommendations so stale items never surface.
  let topRecommendations = [];
  if (optList.available && optList.data.length) {
    const recResIds = [...new Set(optList.data.map((r) => r.cloudResourceId))];
    const liveRes = await CloudResource.find({
      workspaceId,
      _id: { $in: recResIds },
      archivedAt: null,
    })
      .select('_id observedAt')
      .lean();
    const freshIds = new Set(
      liveRes
        .filter((res) => isEvidenceFresh(res.observedAt, now))
        .map((res) => String(res._id)),
    );
    topRecommendations = optList.data
      .filter((r) => freshIds.has(String(r.cloudResourceId)))
      .slice(0, 5)
      .map((r) => ({
        id: String(r._id),
        provider: r.provider,
        category: r.category,
        priority: r.priority,
        title: r.title,
        estimatedMonthlySavingsMinor: r.estimatedMonthlySavingsMinor,
        includedInSavingsTotal: Boolean(r.includedInSavingsTotal),
        status: r.status,
      }));
  }

  const attentionItems = budgets.available
    ? [...budgets.data.items]
        .sort((a, b) => {
          const sa =
            (BUDGET_ATTENTION_RANK[a.currentPeriod?.status] || 0) +
            (a.currentPeriod?.forecastRisk === 'PROJECTED_EXCEEDED' ? 2 : 0);
          const sb =
            (BUDGET_ATTENTION_RANK[b.currentPeriod?.status] || 0) +
            (b.currentPeriod?.forecastRisk === 'PROJECTED_EXCEEDED' ? 2 : 0);
          return (
            sb - sa ||
            (b.currentPeriod?.utilizationBps || 0) -
              (a.currentPeriod?.utilizationBps || 0)
          );
        })
        .slice(0, 5)
    : [];

  const recentValid = anomList.available
    ? anomList.data.map((a) => ({
        id: String(a._id),
        provider: a.provider,
        service: a.service,
        date: a.dateKey,
        excessAmountMinor: a.excessAmountMinor,
        severity: a.severity,
        status: a.status,
      }))
    : [];

  const containsDemo = accounts.some((a) => a.sourceType === 'DEMO');
  const containsImported = accounts.some((a) => a.sourceType === 'CSV');

  return {
    asOf: now.toISOString(),
    currency: 'USD',
    timezone: 'UTC',
    activeMonth: currentMonthKey(now),
    workspaceSummary,
    spendingSummary: mtd.available
      ? {
          scope: `${mtd.data.meta.range.from} to ${mtd.data.meta.range.to} UTC (MTD)`,
          previousScope: `${mtd.data.meta.previousRange.from} to ${mtd.data.meta.previousRange.to} UTC`,
          ...mtd.data.summary,
        }
      : null,
    spendingTrend: trend.available
      ? {
          scope: `${trend.data.meta.range.from} to ${trend.data.meta.range.to} UTC (last 30 days)`,
          ...trend.data.trends,
        }
      : null,
    providerBreakdown: mtd.available ? mtd.data.breakdowns.provider : null,
    topServices: mtd.available ? mtd.data.breakdowns.service.items : null,
    forecastSummary: forecast.available ? forecast.data.forecast : null,
    budgetHealth: budgets.available
      ? {
          summary: budgets.data.summary,
          attentionItems,
        }
      : null,
    anomalySummary: anomSum.available
      ? {
          ...anomSum.data,
          recentValid,
        }
      : null,
    optimizationSummary: optSum.available
      ? {
          ...optSum.data,
          topRecommendations,
        }
      : null,
    advisorActions: advisor.available
      ? {
          items: advisor.data.items,
          total: advisor.data.total,
          impacts: advisor.data.impacts,
          mode: advisor.data.mode,
        }
      : null,
    dataCoverage: mtd.available
      ? {
          currentDayMayBePartial: mtd.data.meta.currentDayMayBePartial,
          missingBillingDays: mtd.data.summary.missingBillingDays,
          incompleteAccountDays: mtd.data.summary.incompleteAccountDays,
          note: mtd.data.meta.coverageMethod,
        }
      : {
          currentDayMayBePartial: true,
          note: 'Analytics coverage summary temporarily unavailable.',
        },
    dataSourceSummary: {
      containsDemo,
      containsImported,
      label:
        containsDemo && containsImported
          ? 'Mixed: simulated demo & CSV imported data'
          : containsDemo
            ? 'Simulated demo billing data'
            : 'CSV imported billing data',
    },
    modules: {
      analytics: { available: mtd.available, error: mtd.error },
      forecast: { available: forecast.available, error: forecast.error },
      budgets: { available: budgets.available, error: budgets.error },
      anomalies: { available: anomSum.available, error: anomSum.error },
      optimization: { available: optSum.available, error: optSum.error },
      advisor: { available: advisor.available, error: advisor.error },
    },
  };
}

export const SAMPLE_BUDGET_NAME = 'Workspace Monthly Guardrail (Sample)';
const SAMPLE_ONBOARDING_KEY = 'DEMO_SAMPLE';

export async function createSampleOnboardingBudget(
  workspaceId,
  userId,
  now = new Date(),
) {
  const existing = await Budget.findOne({
    workspaceId,
    archivedAt: null,
    $or: [
      { onboardingKey: SAMPLE_ONBOARDING_KEY },
      { name: SAMPLE_BUDGET_NAME },
    ],
  }).lean();
  if (existing) {
    return {
      created: false,
      budgetId: String(existing._id),
      name: existing.name,
    };
  }
  const activeMonth = currentMonthKey(now);
  // Reserve the unique partial key atomically before running full evaluation so
  // concurrent onboarding requests cannot create duplicate sample budgets.
  let inserted;
  try {
    inserted = await Budget.create({
      workspaceId,
      createdBy: userId,
      name: SAMPLE_BUDGET_NAME,
      description:
        'Optional sample guardrail created during demo onboarding. Edit or archive freely.',
      amountMinor: 500000, // $5,000.00 monthly sample limit
      currency: 'USD',
      periodType: 'monthly',
      scope: {},
      thresholdsBps: [5000, 8000, 10000],
      startMonth: activeMonth,
      onboardingKey: SAMPLE_ONBOARDING_KEY,
      archivedAt: null,
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
    const winner = await Budget.findOne({
      workspaceId,
      onboardingKey: SAMPLE_ONBOARDING_KEY,
      archivedAt: null,
    }).lean();
    if (!winner) throw error;
    return {
      created: false,
      budgetId: String(winner._id),
      name: winner.name,
    };
  }
  await createBudgetEvaluationFallback(workspaceId, inserted._id, now);
  return {
    created: true,
    budgetId: String(inserted._id),
    name: inserted.name,
  };
}

async function createBudgetEvaluationFallback(workspaceId, budgetId, now) {
  try {
    await evaluateBudgets(workspaceId, {
      budgetIds: [budgetId],
      now,
      sealPast: false,
    });
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'budget.evaluation.failed',
        workspaceId: String(workspaceId),
        budgetId: String(budgetId),
        reason: 'onboarding_sample',
        code: error?.code || 'EVALUATION_FAILED',
      }),
    );
  }
}
