import { Budget } from '../models/budget.model.js';
import { BudgetPeriod } from '../models/budget-period.model.js';
import { BudgetAlert } from '../models/budget-alert.model.js';
import { CloudAccount } from '../models/cloud-account.model.js';
import { requireAccount } from './cloud-account.service.js';
import { evaluateBudgets } from './budget-evaluation.service.js';
import {
  currentMonthKey,
  normalizeScope,
  remainingCalendarDaysForPeriod,
  scopeSummary,
} from '../utils/budget.js';
import { AppError } from '../utils/app-error.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeScope(scope = {}) {
  return {
    provider: scope.provider || null,
    cloudAccountId: scope.cloudAccountId ? String(scope.cloudAccountId) : null,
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

function serializePeriod(period, now = new Date()) {
  if (!period) return null;
  return {
    id: String(period._id),
    periodKey: period.periodKey,
    name: period.name,
    amountMinor: period.amountMinor,
    currency: period.currency,
    scope: serializeScope(period.scope),
    thresholdsBps: period.thresholdsBps,
    observedAmountMinor: period.observedAmountMinor,
    observedRecordCount: period.observedRecordCount,
    availableBillingDays: period.availableBillingDays,
    missingBillingDays: period.missingBillingDays,
    incompleteAccountDays: period.incompleteAccountDays,
    expectedAccountCount: period.expectedAccountCount,
    remainingAmountMinor: period.remainingAmountMinor,
    overspentAmountMinor: period.overspentAmountMinor,
    utilizationBps: period.utilizationBps,
    averageObservedDailyAmountMinor: period.averageObservedDailyAmountMinor,
    daysRemaining: remainingCalendarDaysForPeriod(period.periodKey, now),
    forecastAmountMinor: period.forecastAmountMinor,
    forecastVarianceMinor: period.forecastVarianceMinor,
    forecastAvailable: Boolean(period.forecastAvailable),
    forecastMethod: period.forecastMethod || null,
    forecastRisk: period.forecastRisk || 'UNAVAILABLE',
    status: period.status || 'NO_DATA',
    closedAt: period.closedAt,
    evaluatedAt: period.evaluatedAt,
    evaluationError: period.evaluationError || null,
    coverageCaveat:
      'Observed spend uses recorded daily USD bills (including partial current UTC day). Record presence does not certify complete provider billing.',
  };
}

function serializeBudget(
  budget,
  period,
  accountMap,
  unreadAlertCount = 0,
  now = new Date(),
) {
  const scope = serializeScope(budget.scope);
  return {
    id: String(budget._id),
    name: budget.name,
    description: budget.description || '',
    amountMinor: budget.amountMinor,
    currency: budget.currency,
    periodType: budget.periodType,
    scope,
    scopeLabel: scopeSummary(scope, accountMap),
    thresholdsBps: budget.thresholdsBps,
    startMonth: budget.startMonth,
    archivedAt: budget.archivedAt,
    createdAt: budget.createdAt,
    updatedAt: budget.updatedAt,
    unreadAlertCount,
    currentPeriod: serializePeriod(period, now),
  };
}

function serializeAlert(alert) {
  return {
    id: String(alert._id),
    budgetId: String(alert.budgetId),
    budgetPeriodId: String(alert.budgetPeriodId),
    periodKey: alert.periodKey,
    budgetName: alert.budgetName,
    thresholdBasisPoints: alert.thresholdBasisPoints,
    observedAmountMinor: alert.observedAmountMinor,
    limitAmountMinor: alert.limitAmountMinor,
    utilizationBps: alert.utilizationBps,
    currency: alert.currency,
    statusAtTrigger: alert.statusAtTrigger,
    message: alert.message,
    readAt: alert.readAt,
    isRead: Boolean(alert.readAt),
    createdAt: alert.createdAt,
  };
}

async function validateScopeAccount(workspaceId, scope) {
  if (!scope.cloudAccountId) return null;
  const account = await requireAccount(workspaceId, scope.cloudAccountId);
  if (scope.provider && account.provider !== scope.provider) {
    throw new AppError(
      'Selected cloud account does not belong to the chosen provider.',
      400,
      'SCOPE_MISMATCH',
    );
  }
  return account;
}

async function loadAccountMap(workspaceId) {
  const accounts = await CloudAccount.find({ workspaceId })
    .select('_id accountName provider sourceType status')
    .limit(1000)
    .lean();
  return new Map(accounts.map((a) => [String(a._id), a]));
}

export async function createBudget(
  workspaceId,
  userId,
  input,
  now = new Date(),
) {
  const normalizedScope = normalizeScope(input.scope);
  await validateScopeAccount(workspaceId, normalizedScope);
  const activeMonth = currentMonthKey(now);
  const startMonth = input.startMonth || activeMonth;
  if (startMonth < activeMonth) {
    throw new AppError(
      'Start month must be the current UTC month or a future month.',
      400,
      'INVALID_MONTH',
    );
  }
  const budget = await Budget.create({
    workspaceId,
    createdBy: userId,
    name: input.name,
    description: input.description || '',
    amountMinor: input.amountMinor,
    currency: 'USD',
    periodType: 'monthly',
    scope: normalizedScope,
    thresholdsBps: input.thresholdsBps,
    startMonth,
    archivedAt: null,
  });

  let evalError = null;
  try {
    if (startMonth <= activeMonth) {
      await evaluateBudgets(workspaceId, {
        budgetIds: [budget._id],
        now,
        sealPast: false,
      });
    }
  } catch (error) {
    evalError = error instanceof AppError ? error.code : 'EVALUATION_FAILED';
    console.error(
      JSON.stringify({
        event: 'budget.evaluation.failed',
        workspaceId: String(workspaceId),
        budgetId: String(budget._id),
        reason: 'budget_create',
        code: evalError,
      }),
    );
  }

  const [period, accountMap] = await Promise.all([
    BudgetPeriod.findOne({
      workspaceId,
      budgetId: budget._id,
      periodKey: activeMonth,
    }).lean(),
    loadAccountMap(workspaceId),
  ]);
  const unread = await BudgetAlert.countDocuments({
    workspaceId,
    budgetId: budget._id,
    readAt: null,
  });
  return {
    budget: serializeBudget(budget, period, accountMap, unread, now),
    evaluationError: evalError,
  };
}

export async function listBudgets(workspaceId, query, now = new Date()) {
  const activeMonth = currentMonthKey(now);
  const filter = { workspaceId };
  if (query.includeArchived !== 'true') filter.archivedAt = null;
  if (query.provider) filter['scope.provider'] = query.provider;
  if (query.search)
    filter.name = { $regex: escapeRegex(query.search), $options: 'i' };

  const [budgets, accountMap] = await Promise.all([
    Budget.find(filter)
      .sort({ archivedAt: 1, createdAt: -1, _id: -1 })
      .limit(200)
      .lean(),
    loadAccountMap(workspaceId),
  ]);

  const budgetIds = budgets.map((b) => b._id);
  const [periods, unreadAgg] = await Promise.all([
    budgetIds.length
      ? BudgetPeriod.find({
          workspaceId,
          budgetId: { $in: budgetIds },
          periodKey: activeMonth,
        }).lean()
      : [],
    budgetIds.length
      ? BudgetAlert.aggregate([
          {
            $match: {
              workspaceId,
              budgetId: { $in: budgetIds },
              readAt: null,
            },
          },
          { $group: { _id: '$budgetId', count: { $sum: 1 } } },
        ])
      : [],
  ]);

  const periodMap = new Map(periods.map((p) => [String(p.budgetId), p]));
  const unreadMap = new Map(unreadAgg.map((r) => [String(r._id), r.count]));

  const serialized = budgets.map((b) =>
    serializeBudget(
      b,
      periodMap.get(String(b._id)) || null,
      accountMap,
      unreadMap.get(String(b._id)) || 0,
      now,
    ),
  );

  // Summary counts across matching active (non-archived) budgets (no summed
  // monetary totals because overlapping budgets can double-count spend).
  const activeItems = serialized.filter((item) => !item.archivedAt);
  const summary = {
    activeCount: activeItems.length,
    onTrackCount: activeItems.filter(
      (i) => i.currentPeriod?.status === 'ON_TRACK',
    ).length,
    warningCount: activeItems.filter(
      (i) => i.currentPeriod?.status === 'WARNING',
    ).length,
    exceededOrReachedCount: activeItems.filter((i) =>
      ['REACHED', 'EXCEEDED'].includes(i.currentPeriod?.status),
    ).length,
    noDataCount: activeItems.filter(
      (i) => !i.currentPeriod || i.currentPeriod.status === 'NO_DATA',
    ).length,
    projectedRiskCount: activeItems.filter(
      (i) => i.currentPeriod?.forecastRisk === 'PROJECTED_EXCEEDED',
    ).length,
    activeMonth,
    overlapCaveat:
      'Budgets can overlap across providers, accounts, services and tags; combined budget limits or spend are intentionally not summed as workspace totals.',
  };

  const filtered =
    query.status === 'ALL'
      ? serialized
      : serialized.filter(
          (item) => (item.currentPeriod?.status || 'NO_DATA') === query.status,
        );

  const total = filtered.length;
  const page = query.page;
  const limit = query.limit;
  const items = filtered.slice((page - 1) * limit, page * limit);

  return {
    items,
    summary,
    pagination: {
      page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
    accounts: [...accountMap.values()].map((a) => ({
      id: String(a._id),
      name: a.accountName,
      provider: a.provider,
      sourceType: a.sourceType,
      status: a.status,
    })),
  };
}

export async function getBudgetDetail(workspaceId, budgetId, now = new Date()) {
  const budget = await Budget.findOne({ _id: budgetId, workspaceId }).lean();
  if (!budget) throw new AppError('Budget not found.', 404, 'BUDGET_NOT_FOUND');
  const activeMonth = currentMonthKey(now);
  const [period, accountMap, recentAlerts, unreadCount] = await Promise.all([
    BudgetPeriod.findOne({
      workspaceId,
      budgetId: budget._id,
      periodKey: activeMonth,
    }).lean(),
    loadAccountMap(workspaceId),
    BudgetAlert.find({ workspaceId, budgetId: budget._id })
      .sort({ createdAt: -1, _id: -1 })
      .limit(20)
      .lean(),
    BudgetAlert.countDocuments({
      workspaceId,
      budgetId: budget._id,
      readAt: null,
    }),
  ]);
  return {
    budget: serializeBudget(budget, period, accountMap, unreadCount, now),
    recentAlerts: recentAlerts.map(serializeAlert),
  };
}

export async function updateBudget(
  workspaceId,
  budgetId,
  input,
  now = new Date(),
) {
  const budget = await Budget.findOne({ _id: budgetId, workspaceId });
  if (!budget) throw new AppError('Budget not found.', 404, 'BUDGET_NOT_FOUND');
  if (budget.archivedAt)
    throw new AppError(
      'Archived budgets cannot be edited.',
      409,
      'BUDGET_ARCHIVED',
    );

  const activeMonth = currentMonthKey(now);
  if (input.name !== undefined) budget.name = input.name;
  if (input.description !== undefined) budget.description = input.description;
  if (input.amountMinor !== undefined) budget.amountMinor = input.amountMinor;
  if (input.thresholdsBps !== undefined)
    budget.thresholdsBps = input.thresholdsBps;
  if (input.scope !== undefined) {
    const nextScope = normalizeScope(input.scope);
    await validateScopeAccount(workspaceId, nextScope);
    budget.scope = nextScope;
  }
  if (input.startMonth !== undefined) {
    // Do not allow retroactively pushing startMonth into closed past months.
    if (
      input.startMonth < activeMonth &&
      input.startMonth !== budget.startMonth
    ) {
      throw new AppError(
        'Cannot move start month into a past calendar month.',
        400,
        'INVALID_MONTH',
      );
    }
    budget.startMonth = input.startMonth;
  }

  await budget.save();

  let evalError = null;
  try {
    if (budget.startMonth <= activeMonth) {
      await evaluateBudgets(workspaceId, {
        budgetIds: [budget._id],
        now,
        sealPast: false,
      });
    }
  } catch (error) {
    evalError = error instanceof AppError ? error.code : 'EVALUATION_FAILED';
    console.error(
      JSON.stringify({
        event: 'budget.evaluation.failed',
        workspaceId: String(workspaceId),
        budgetId: String(budget._id),
        reason: 'budget_update',
        code: evalError,
      }),
    );
  }

  const [period, accountMap, unreadCount] = await Promise.all([
    BudgetPeriod.findOne({
      workspaceId,
      budgetId: budget._id,
      periodKey: activeMonth,
    }).lean(),
    loadAccountMap(workspaceId),
    BudgetAlert.countDocuments({
      workspaceId,
      budgetId: budget._id,
      readAt: null,
    }),
  ]);
  return {
    budget: serializeBudget(budget, period, accountMap, unreadCount, now),
    evaluationError: evalError,
  };
}

export async function archiveBudget(workspaceId, budgetId, now = new Date()) {
  const budget = await Budget.findOne({ _id: budgetId, workspaceId });
  if (!budget) throw new AppError('Budget not found.', 404, 'BUDGET_NOT_FOUND');
  if (!budget.archivedAt) {
    budget.archivedAt = now;
    await budget.save();
  }
  const activeMonth = currentMonthKey(now);
  const [period, accountMap, unreadCount] = await Promise.all([
    BudgetPeriod.findOne({
      workspaceId,
      budgetId: budget._id,
      periodKey: activeMonth,
    }).lean(),
    loadAccountMap(workspaceId),
    BudgetAlert.countDocuments({
      workspaceId,
      budgetId: budget._id,
      readAt: null,
    }),
  ]);
  return {
    budget: serializeBudget(budget, period, accountMap, unreadCount, now),
  };
}

export async function getBudgetHistory(
  workspaceId,
  budgetId,
  query,
  now = new Date(),
) {
  const budget = await Budget.findOne({ _id: budgetId, workspaceId })
    .select('_id name')
    .lean();
  if (!budget) throw new AppError('Budget not found.', 404, 'BUDGET_NOT_FOUND');
  const filter = { workspaceId, budgetId: budget._id };
  const [total, periods] = await Promise.all([
    BudgetPeriod.countDocuments(filter),
    BudgetPeriod.find(filter)
      .sort({ periodKey: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
  ]);
  const periodKeys = periods.map((p) => p.periodKey);
  const alerts = periodKeys.length
    ? await BudgetAlert.find({
        workspaceId,
        budgetId: budget._id,
        periodKey: { $in: periodKeys },
      })
        .sort({ thresholdBasisPoints: 1 })
        .lean()
    : [];
  const alertsByPeriod = new Map();
  for (const alert of alerts) {
    if (!alertsByPeriod.has(alert.periodKey))
      alertsByPeriod.set(alert.periodKey, []);
    alertsByPeriod.get(alert.periodKey).push(serializeAlert(alert));
  }
  return {
    items: periods.map((p) => ({
      ...serializePeriod(p, now),
      alerts: alertsByPeriod.get(p.periodKey) || [],
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function evaluateSingleBudget(
  workspaceId,
  budgetId,
  now = new Date(),
) {
  const budget = await Budget.findOne({ _id: budgetId, workspaceId }).lean();
  if (!budget) throw new AppError('Budget not found.', 404, 'BUDGET_NOT_FOUND');
  if (budget.archivedAt)
    throw new AppError(
      'Archived budgets cannot be reevaluated.',
      409,
      'BUDGET_ARCHIVED',
    );
  const activeMonth = currentMonthKey(now);
  const result = await evaluateBudgets(workspaceId, {
    budgetIds: [budget._id],
    now,
    sealPast: true,
  });
  const [period, accountMap, unreadCount] = await Promise.all([
    BudgetPeriod.findOne({
      workspaceId,
      budgetId: budget._id,
      periodKey: activeMonth,
    }).lean(),
    loadAccountMap(workspaceId),
    BudgetAlert.countDocuments({
      workspaceId,
      budgetId: budget._id,
      readAt: null,
    }),
  ]);
  return {
    budget: serializeBudget(budget, period, accountMap, unreadCount, now),
    alertsCreated: result.alertsCreated,
    periodKey: activeMonth,
  };
}

export async function listBudgetAlerts(workspaceId, query) {
  const filter = { workspaceId };
  if (query.budgetId) filter.budgetId = query.budgetId;
  if (query.periodKey) filter.periodKey = query.periodKey;
  if (query.readState === 'unread') filter.readAt = null;
  if (query.readState === 'read') filter.readAt = { $ne: null };

  const [total, items, unreadCount] = await Promise.all([
    BudgetAlert.countDocuments(filter),
    BudgetAlert.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    BudgetAlert.countDocuments({ workspaceId, readAt: null }),
  ]);

  return {
    items: items.map(serializeAlert),
    unreadCount,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
    readStateSemantics: 'shared-workspace',
  };
}

export async function getUnreadAlertCount(workspaceId) {
  const unreadCount = await BudgetAlert.countDocuments({
    workspaceId,
    readAt: null,
  });
  return { unreadCount, readStateSemantics: 'shared-workspace' };
}

export async function markAlertRead(
  workspaceId,
  userId,
  alertId,
  now = new Date(),
) {
  const updated = await BudgetAlert.findOneAndUpdate(
    { _id: alertId, workspaceId, readAt: null },
    { $set: { readAt: now, readBy: userId } },
    { returnDocument: 'after' },
  ).lean();
  const alert =
    updated ||
    (await BudgetAlert.findOne({ _id: alertId, workspaceId }).lean());
  if (!alert) throw new AppError('Alert not found.', 404, 'ALERT_NOT_FOUND');
  const unreadCount = await BudgetAlert.countDocuments({
    workspaceId,
    readAt: null,
  });
  return { alert: serializeAlert(alert), unreadCount };
}

export async function markAllAlertsRead(workspaceId, userId, now = new Date()) {
  const updated = await BudgetAlert.updateMany(
    { workspaceId, readAt: null },
    { $set: { readAt: now, readBy: userId } },
  );
  return {
    markedCount: updated.modifiedCount || 0,
    unreadCount: 0,
  };
}
