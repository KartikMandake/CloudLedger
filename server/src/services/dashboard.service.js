import { CloudAccount } from '../models/cloud-account.model.js';
import { CloudResource } from '../models/cloud-resource.model.js';
import { Budget } from '../models/budget.model.js';
import { BudgetAlert } from '../models/budget-alert.model.js';
import { Anomaly } from '../models/anomaly.model.js';
import { getAnalytics } from './analytics/analytics.service.js';
import { listBudgets, createBudget } from './budget.service.js';
import { getAnomalySummary, listAnomalies } from './anomaly.service.js';
import {
  getRecommendationsSummary,
  listRecommendations,
} from './optimization.service.js';
import { getAdvisorActions } from './advisor.service.js';
import { currentMonthKey } from '../utils/budget.js';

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
        limit: 5,
        search: '',
        status: 'ALL',
        includeArchived: 'false',
      },
      now,
    ),
    getAnomalySummary(workspaceId, { validOnly: 'true' }),
    listAnomalies(workspaceId, {
      page: 1,
      limit: 5,
      validOnly: 'true',
      search: '',
      sortBy: 'excess',
      order: 'desc',
    }),
    getRecommendationsSummary(workspaceId, { now }),
    listRecommendations(workspaceId, {
      page: 1,
      limit: 5,
      validOnly: 'true',
      sortBy: 'savings',
      order: 'desc',
    }),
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
          attentionItems: budgets.data.items.slice(0, 5),
        }
      : null,
    anomalySummary: anomSum.available
      ? {
          ...anomSum.data,
          recentValid: anomList.available
            ? anomList.data.items.filter((a) =>
                ['OPEN', 'ACKNOWLEDGED'].includes(a.status),
              )
            : [],
        }
      : null,
    optimizationSummary: optSum.available
      ? {
          ...optSum.data,
          topRecommendations: optList.available
            ? optList.data.items.filter((r) =>
                ['OPEN', 'ACCEPTED'].includes(r.status),
              )
            : [],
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

export async function createSampleOnboardingBudget(
  workspaceId,
  userId,
  now = new Date(),
) {
  const existing = await Budget.findOne({
    workspaceId,
    name: SAMPLE_BUDGET_NAME,
    archivedAt: null,
  }).lean();
  if (existing) {
    return {
      created: false,
      budgetId: String(existing._id),
      name: existing.name,
    };
  }
  const result = await createBudget(
    workspaceId,
    userId,
    {
      name: SAMPLE_BUDGET_NAME,
      description:
        'Optional sample guardrail created during demo onboarding. Edit or archive freely.',
      amountMinor: 500000, // $5,000.00 monthly sample limit
      currency: 'USD',
      periodType: 'monthly',
      scope: {},
      thresholdsBps: [5000, 8000, 10000],
    },
    now,
  );
  return {
    created: true,
    budgetId: result.budget.id,
    name: result.budget.name,
  };
}
