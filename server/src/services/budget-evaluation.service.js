import { Budget } from '../models/budget.model.js';
import { BudgetPeriod } from '../models/budget-period.model.js';
import { BudgetAlert } from '../models/budget-alert.model.js';
import { CloudAccount } from '../models/cloud-account.model.js';
import { CostRecord } from '../models/cost-record.model.js';
import { AppError } from '../utils/app-error.js';
import { utcToday } from '../utils/billing.js';
import { addDays, monthStart } from '../utils/analytics-dates.js';
import { sumMinor } from '../utils/analytics-money.js';
import { observationDays } from './analytics/calculations.service.js';
import { forecastFromObservations } from './analytics/forecast.service.js';
import {
  computeBudgetMetrics,
  currentMonthKey,
  elapsedCalendarDaysForPeriod,
  formatAlertMessage,
  monthBounds,
  normalizeScope,
  reachedThresholds,
  scopeToAnalyticsQuery,
} from '../utils/budget.js';

export const EVALUATION_BATCH_SIZE = 20;
export const MAX_EVALUATED_BUDGETS = 200;

function filterAccountsForScope(accounts, scope) {
  return accounts.filter((account) => {
    if (
      scope.cloudAccountId &&
      String(account._id) !== String(scope.cloudAccountId)
    )
      return false;
    if (scope.provider && account.provider !== scope.provider) return false;
    return true;
  });
}

function buildRecordMatchForScope(workspaceId, scope, matchedAccounts) {
  const match = {
    workspaceId,
    cloudAccountId: { $in: matchedAccounts.map((a) => a._id) },
  };
  for (const field of ['service', 'region']) {
    if (scope[field]) match[field] = scope[field];
  }
  for (const tag of ['project', 'team', 'environment']) {
    if (scope[`${tag}Missing`]) {
      match.$and = [
        ...(match.$and || []),
        { $or: [{ [`tags.${tag}`]: '' }, { [`tags.${tag}`]: null }] },
      ];
    } else if (scope[tag]) {
      match[`tags.${tag}`] = scope[tag];
    }
  }
  return match;
}

function dailyFacetPipeline(recordMatch, from, to) {
  return [
    {
      $match: {
        ...recordMatch,
        date: { $gte: from, $lt: addDays(to, 1) },
      },
    },
    {
      $group: {
        _id: { date: '$date', account: '$cloudAccountId' },
        amount: { $sum: '$costAmountMinor' },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.date': 1, '_id.account': 1 } },
    { $limit: 20001 },
  ];
}

function scopeFromDoc(scope = {}) {
  return {
    provider: scope.provider || null,
    cloudAccountId: scope.cloudAccountId || null,
    service: scope.service || null,
    region: scope.region || null,
    project: scope.projectMissing ? null : scope.project || null,
    team: scope.teamMissing ? null : scope.team || null,
    environment: scope.environmentMissing ? null : scope.environment || null,
    projectMissing: Boolean(scope.projectMissing),
    teamMissing: Boolean(scope.teamMissing),
    environmentMissing: Boolean(scope.environmentMissing),
  };
}

function computeEvaluationFromRows({
  budgetConfig,
  periodKey,
  dailyRows,
  matchedAccounts,
  isCurrentMonth,
  now,
}) {
  const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
  const bounds = monthBounds(periodKey);
  const scope = normalizeScope(budgetConfig.scope);
  const query = scopeToAnalyticsQuery(scope);
  const endForObservation = isCurrentMonth ? today : bounds.to;
  const evalScope = {
    range: {
      from: bounds.from,
      to: endForObservation,
      today,
      days: elapsedCalendarDaysForPeriod(periodKey, now),
    },
    accounts: matchedAccounts,
    query,
    now,
  };
  const mtdRows = dailyRows.filter((row) => {
    const day = utcToday(row._id.date);
    return day >= bounds.fromStr && day <= utcToday(endForObservation);
  });
  const days = observationDays(
    mtdRows,
    evalScope,
    bounds.from,
    endForObservation,
  );
  const observedDays = days.filter((d) => d.observed);
  const observedAmountMinor = observedDays.length
    ? sumMinor(observedDays.map((d) => d.amountMinor))
    : null;
  const recordCount = mtdRows.reduce((sum, r) => sum + (r.count || 0), 0);
  const incompleteAccountDays = days.filter(
    (d) => !d.hasAllAccountObservations,
  ).length;
  const expectedAccountCount = days[0]?.expectedAccountCount || 0;

  let forecast = {
    available: false,
    forecastAmountMinor: null,
    method: 'recent-seven-complete-calendar-days-v1',
  };
  if (isCurrentMonth) {
    forecast = forecastFromObservations(
      { forecastDaily: dailyRows, previousMonthStats: [] },
      evalScope,
    );
  }

  const metrics = computeBudgetMetrics({
    amountMinor: budgetConfig.amountMinor,
    thresholdsBps: budgetConfig.thresholdsBps,
    observedAmountMinor,
    availableBillingDays: observedDays.length,
    expectedDays: elapsedCalendarDaysForPeriod(periodKey, now),
    incompleteAccountDays,
    forecastAmountMinor: forecast.forecastAmountMinor,
    forecastAvailable: forecast.available,
    periodKey,
    now,
  });

  return {
    metrics,
    observedRecordCount: recordCount,
    expectedAccountCount,
    forecastMethod: isCurrentMonth ? forecast.method : null,
  };
}

async function aggregateBatchDaily(workspaceId, items, from, to) {
  if (!items.length) return {};
  const facets = {};
  for (const item of items) {
    facets[item.facetKey] = dailyFacetPipeline(
      item.recordMatch,
      item.from || from,
      item.to || to,
    );
  }
  try {
    const [result] = await CostRecord.aggregate([
      {
        $match: {
          workspaceId,
          date: { $gte: from, $lt: addDays(to, 1) },
        },
      },
      { $facet: facets },
    ]).option({ maxTimeMS: 15000 });
    return result || {};
  } catch (error) {
    if (error.code === 50)
      throw new AppError(
        'Budget evaluation timed out. Try evaluating a single budget.',
        503,
        'EVALUATION_TIMEOUT',
      );
    throw error;
  }
}

async function upsertAlertsIdempotently({
  workspaceId,
  budgetId,
  periodDoc,
  metrics,
}) {
  if (metrics.observedAmountMinor === null) return 0;
  const triggered = reachedThresholds(
    metrics.observedAmountMinor,
    periodDoc.amountMinor,
    periodDoc.thresholdsBps,
  );
  let inserted = 0;
  for (const thresholdBasisPoints of triggered) {
    const statusAtTrigger =
      metrics.status === 'NO_DATA' ? 'ON_TRACK' : metrics.status;
    const message = formatAlertMessage({
      budgetName: periodDoc.name,
      periodKey: periodDoc.periodKey,
      thresholdBasisPoints,
      observedAmountMinor: metrics.observedAmountMinor,
      limitAmountMinor: periodDoc.amountMinor,
      utilizationBps: metrics.utilizationBps,
    });
    try {
      const outcome = await BudgetAlert.updateOne(
        {
          workspaceId,
          budgetId,
          periodKey: periodDoc.periodKey,
          thresholdBasisPoints,
        },
        {
          $setOnInsert: {
            workspaceId,
            budgetId,
            budgetPeriodId: periodDoc._id,
            periodKey: periodDoc.periodKey,
            budgetName: periodDoc.name,
            thresholdBasisPoints,
            observedAmountMinor: metrics.observedAmountMinor,
            limitAmountMinor: periodDoc.amountMinor,
            utilizationBps: metrics.utilizationBps,
            currency: 'USD',
            statusAtTrigger,
            message,
            readAt: null,
            readBy: null,
          },
        },
        { upsert: true },
      );
      if (outcome.upsertedCount > 0) inserted += 1;
    } catch (error) {
      // Concurrent identical upserts can raise E11000 on the unique index;
      // treat that as already persisted (idempotent).
      if (error.code !== 11000) throw error;
    }
  }
  return inserted;
}

async function sealPreviousOpenPeriods(
  workspaceId,
  accounts,
  activePeriodKey,
  now,
) {
  const openPast = await BudgetPeriod.find({
    workspaceId,
    periodKey: { $lt: activePeriodKey },
    closedAt: null,
  })
    .limit(MAX_EVALUATED_BUDGETS)
    .lean();
  if (!openPast.length) return 0;

  let sealed = 0;
  for (let i = 0; i < openPast.length; i += EVALUATION_BATCH_SIZE) {
    const batch = openPast.slice(i, i + EVALUATION_BATCH_SIZE);
    const items = batch.map((period, idx) => {
      const bounds = monthBounds(period.periodKey);
      const scope = scopeFromDoc(period.scope);
      const matchedAccounts = filterAccountsForScope(accounts, scope);
      return {
        facetKey: `past_${idx}`,
        period,
        bounds,
        matchedAccounts,
        from: bounds.from,
        to: bounds.to,
        recordMatch: buildRecordMatchForScope(
          workspaceId,
          scope,
          matchedAccounts,
        ),
      };
    });
    const minFrom = new Date(Math.min(...items.map((x) => x.from.getTime())));
    const maxTo = new Date(Math.max(...items.map((x) => x.to.getTime())));
    const facetResult = await aggregateBatchDaily(
      workspaceId,
      items,
      minFrom,
      maxTo,
    );
    for (const item of items) {
      const rows = facetResult[item.facetKey] || [];
      if (rows.length > 20000) continue;
      // Use the historical period's OWN snapshot amount/scope/thresholds.
      const { metrics, observedRecordCount, expectedAccountCount } =
        computeEvaluationFromRows({
          budgetConfig: item.period,
          periodKey: item.period.periodKey,
          dailyRows: rows,
          matchedAccounts: item.matchedAccounts,
          isCurrentMonth: false,
          now,
        });
      const updated = await BudgetPeriod.findOneAndUpdate(
        { _id: item.period._id, workspaceId, closedAt: null },
        {
          $set: {
            observedAmountMinor: metrics.observedAmountMinor,
            observedRecordCount,
            availableBillingDays: metrics.availableBillingDays,
            missingBillingDays: metrics.missingBillingDays,
            incompleteAccountDays: metrics.incompleteAccountDays,
            expectedAccountCount,
            remainingAmountMinor: metrics.remainingAmountMinor,
            overspentAmountMinor: metrics.overspentAmountMinor,
            utilizationBps: metrics.utilizationBps,
            averageObservedDailyAmountMinor:
              metrics.averageObservedDailyAmountMinor,
            forecastAmountMinor: null,
            forecastVarianceMinor: null,
            forecastAvailable: false,
            forecastMethod: null,
            forecastRisk: 'UNAVAILABLE',
            status: metrics.status,
            closedAt: now,
            evaluatedAt: now,
            evaluationError: null,
          },
        },
        { returnDocument: 'after' },
      );
      if (updated) {
        await upsertAlertsIdempotently({
          workspaceId,
          budgetId: updated.budgetId,
          periodDoc: updated,
          metrics,
        });
        sealed += 1;
      }
    }
  }
  return sealed;
}

export async function evaluateBudgets(
  workspaceId,
  { budgetIds = null, now = new Date(), sealPast = true } = {},
) {
  const activePeriodKey = currentMonthKey(now);
  const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
  const accounts = await CloudAccount.find({ workspaceId })
    .select('_id accountName provider sourceType status')
    .limit(1001)
    .lean();
  if (accounts.length > 1000)
    throw new AppError(
      'Workspace exceeds supported account evaluation limit (1000).',
      422,
      'EVALUATION_LIMIT',
    );

  if (sealPast && !budgetIds) {
    await sealPreviousOpenPeriods(workspaceId, accounts, activePeriodKey, now);
  }

  const budgetFilter = {
    workspaceId,
    archivedAt: null,
    startMonth: { $lte: activePeriodKey },
  };
  if (budgetIds) budgetFilter._id = { $in: budgetIds };
  const budgets = await Budget.find(budgetFilter)
    .limit(MAX_EVALUATED_BUDGETS + 1)
    .lean();
  if (budgets.length > MAX_EVALUATED_BUDGETS)
    throw new AppError(
      'Too many active budgets to evaluate in one pass.',
      422,
      'EVALUATION_LIMIT',
    );

  const monthStartDt = monthStart(today);
  const forecastWindowStart = addDays(today, -7);
  const queryFrom = new Date(
    Math.min(monthStartDt.getTime(), forecastWindowStart.getTime()),
  );

  const evaluated = [];
  let alertsCreated = 0;

  for (let i = 0; i < budgets.length; i += EVALUATION_BATCH_SIZE) {
    const batch = budgets.slice(i, i + EVALUATION_BATCH_SIZE);
    const items = batch.map((budget, idx) => {
      const scope = scopeFromDoc(budget.scope);
      const matchedAccounts = filterAccountsForScope(accounts, scope);
      return {
        facetKey: `b_${idx}`,
        budget,
        scope,
        matchedAccounts,
        recordMatch: buildRecordMatchForScope(
          workspaceId,
          scope,
          matchedAccounts,
        ),
      };
    });
    const facetResult = await aggregateBatchDaily(
      workspaceId,
      items,
      queryFrom,
      today,
    );

    for (const item of items) {
      const rows = facetResult[item.facetKey] || [];
      if (rows.length > 20000) {
        const message =
          'Budget evaluation scope exceeded 20000 daily account cells.';
        await BudgetPeriod.findOneAndUpdate(
          {
            workspaceId,
            budgetId: item.budget._id,
            periodKey: activePeriodKey,
          },
          {
            $set: {
              name: item.budget.name,
              amountMinor: item.budget.amountMinor,
              currency: 'USD',
              scope: item.scope,
              thresholdsBps: item.budget.thresholdsBps,
              evaluationError: message,
              evaluatedAt: now,
            },
          },
          { upsert: true },
        );
        continue;
      }

      const {
        metrics,
        observedRecordCount,
        expectedAccountCount,
        forecastMethod,
      } = computeEvaluationFromRows({
        budgetConfig: {
          amountMinor: item.budget.amountMinor,
          scope: item.scope,
          thresholdsBps: item.budget.thresholdsBps,
        },
        periodKey: activePeriodKey,
        dailyRows: rows,
        matchedAccounts: item.matchedAccounts,
        isCurrentMonth: true,
        now,
      });

      let periodDoc;
      const update = {
        $set: {
          name: item.budget.name,
          amountMinor: item.budget.amountMinor,
          currency: 'USD',
          scope: item.scope,
          thresholdsBps: item.budget.thresholdsBps,
          observedAmountMinor: metrics.observedAmountMinor,
          observedRecordCount,
          availableBillingDays: metrics.availableBillingDays,
          missingBillingDays: metrics.missingBillingDays,
          incompleteAccountDays: metrics.incompleteAccountDays,
          expectedAccountCount,
          remainingAmountMinor: metrics.remainingAmountMinor,
          overspentAmountMinor: metrics.overspentAmountMinor,
          utilizationBps: metrics.utilizationBps,
          averageObservedDailyAmountMinor:
            metrics.averageObservedDailyAmountMinor,
          forecastAmountMinor: metrics.forecastAmountMinor,
          forecastVarianceMinor: metrics.forecastVarianceMinor,
          forecastAvailable: metrics.forecastAvailable,
          forecastMethod,
          forecastRisk: metrics.forecastRisk,
          status: metrics.status,
          evaluatedAt: now,
          evaluationError: null,
        },
        $setOnInsert: {
          workspaceId,
          budgetId: item.budget._id,
          periodKey: activePeriodKey,
          closedAt: null,
        },
      };
      try {
        periodDoc = await BudgetPeriod.findOneAndUpdate(
          {
            workspaceId,
            budgetId: item.budget._id,
            periodKey: activePeriodKey,
          },
          update,
          { upsert: true, returnDocument: 'after' },
        );
      } catch (error) {
        if (error.code !== 11000) throw error;
        periodDoc = await BudgetPeriod.findOneAndUpdate(
          {
            workspaceId,
            budgetId: item.budget._id,
            periodKey: activePeriodKey,
          },
          { $set: update.$set },
          { returnDocument: 'after' },
        );
      }

      const created = await upsertAlertsIdempotently({
        workspaceId,
        budgetId: item.budget._id,
        periodDoc,
        metrics,
      });
      alertsCreated += created;
      evaluated.push({ budgetId: String(item.budget._id), periodDoc, metrics });
    }
  }

  return {
    periodKey: activePeriodKey,
    evaluatedCount: evaluated.length,
    alertsCreated,
    evaluated,
  };
}

export async function evaluateWorkspaceBudgetsSafe(
  workspaceId,
  { reason = 'billing_sync', now = new Date() } = {},
) {
  try {
    const result = await evaluateBudgets(workspaceId, { now });
    if (result.evaluatedCount > 0 || result.alertsCreated > 0) {
      console.info(
        JSON.stringify({
          event: 'budget.evaluation.completed',
          workspaceId: String(workspaceId),
          reason,
          evaluatedCount: result.evaluatedCount,
          alertsCreated: result.alertsCreated,
        }),
      );
    }
    return { ok: true, ...result };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'budget.evaluation.failed',
        workspaceId: String(workspaceId),
        reason,
        code: error instanceof AppError ? error.code : 'EVALUATION_FAILED',
      }),
    );
    return {
      ok: false,
      error: error instanceof AppError ? error.code : 'EVALUATION_FAILED',
    };
  }
}
