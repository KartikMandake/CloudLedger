import { CloudAccount } from '../../models/cloud-account.model.js';
import { CostRecord } from '../../models/cost-record.model.js';
import { requireAccount } from '../cloud-account.service.js';
import {
  resolveRange,
  monthStart,
  previousMonth,
  addDays,
} from '../../utils/analytics-dates.js';
import { AppError } from '../../utils/app-error.js';
import { utcToday } from '../../utils/billing.js';

export const MAX_GROUPS = 1000;
export const dimensionField = {
  provider: '$provider',
  service: '$service',
  region: '$region',
  account: '$cloudAccountId',
  project: { $ifNull: ['$tags.project', ''] },
  team: { $ifNull: ['$tags.team', ''] },
  environment: { $ifNull: ['$tags.environment', ''] },
};
const dateMatch = (from, to) => ({ date: { $gte: from, $lt: addDays(to, 1) } });
const stats = (from, to) => [
  { $match: dateMatch(from, to) },
  {
    $group: {
      _id: null,
      amount: { $sum: '$costAmountMinor' },
      count: { $sum: 1 },
      services: { $addToSet: '$service' },
      accounts: { $addToSet: '$cloudAccountId' },
      providers: { $addToSet: '$provider' },
      dates: { $addToSet: '$date' },
    },
  },
];
const daily = (from, to) => [
  { $match: dateMatch(from, to) },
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
const breakdown = (dimension, from, to) => [
  { $match: dateMatch(from, to) },
  {
    $group: {
      _id: dimensionField[dimension],
      amount: { $sum: '$costAmountMinor' },
      count: { $sum: 1 },
    },
  },
  { $sort: { amount: -1, _id: 1 } },
  { $limit: MAX_GROUPS + 1 },
];

export async function analyticsScope(workspaceId, query, now = new Date()) {
  const range = resolveRange(query, now);
  if (query.cloudAccountId)
    await requireAccount(workspaceId, query.cloudAccountId);
  const accountsFilter = { workspaceId };
  if (query.cloudAccountId) accountsFilter._id = query.cloudAccountId;
  if (query.provider) accountsFilter.provider = query.provider;
  if (query.sourceType) accountsFilter.sourceType = query.sourceType;
  if (query.excludeArchived === 'true')
    accountsFilter.status = { $ne: 'ARCHIVED' };
  const accounts = await CloudAccount.find(accountsFilter)
    .select('_id accountName provider sourceType status')
    .limit(1001)
    .lean();
  if (accounts.length > 1000)
    throw new AppError(
      'Narrow the account/provider filter to at most 1000 accounts.',
      422,
      'ANALYTICS_LIMIT',
    );
  const match = {
    workspaceId,
    cloudAccountId: { $in: accounts.map((account) => account._id) },
  };
  for (const field of ['service', 'region'])
    if (query[field]) match[field] = query[field];
  for (const tag of ['project', 'team', 'environment']) {
    if (query[tag]) match[`tags.${tag}`] = query[tag];
    if (query[`${tag}Missing`])
      match.$and = [
        ...(match.$and || []),
        { $or: [{ [`tags.${tag}`]: '' }, { [`tags.${tag}`]: null }] },
      ];
  }
  return { range, accounts, match, workspaceId, query, now };
}

export function buildAnalyticsPipeline(scope, purpose = 'explorer') {
  const { range: r, accounts, query } = scope;
  const month = monthStart(r.today);
  const historicalStart = previousMonth(r.today);
  const forecastStart = new Date(
    Math.min(month.getTime(), addDays(r.today, -7).getTime()),
  );
  const ranges =
    purpose === 'forecast'
      ? [dateMatch(historicalStart, r.today)]
      : [
          dateMatch(r.from, r.to),
          dateMatch(r.previousFrom, r.previousTo),
          dateMatch(month, r.today),
        ];
  const facets = {};
  const oneOf = (...values) => values.includes(purpose);
  if (oneOf('explorer', 'summary', 'comparison', 'breakdown'))
    facets.selectedStats = stats(r.from, r.to);
  if (oneOf('explorer', 'summary', 'comparison'))
    facets.previousStats = stats(r.previousFrom, r.previousTo);
  if (oneOf('explorer', 'summary', 'trends', 'heatmap'))
    facets.selectedDaily = daily(r.from, r.to);
  if (oneOf('explorer', 'summary')) facets.mtdDaily = daily(month, r.today);
  if (purpose === 'forecast') {
    facets.forecastDaily = daily(forecastStart, r.today);
    facets.previousMonthStats = stats(historicalStart, addDays(month, -1));
  }
  if (oneOf('explorer', 'breakdown')) {
    for (const dimension of purpose === 'explorer'
      ? Object.keys(dimensionField)
      : [query.groupBy])
      facets[`breakdown_${dimension}`] = breakdown(dimension, r.from, r.to);
  }
  if (oneOf('explorer', 'comparison')) {
    for (const dimension of ['provider', 'service']) {
      facets[`variance_${dimension}_current`] = breakdown(
        dimension,
        r.from,
        r.to,
      );
      facets[`variance_${dimension}_previous`] = breakdown(
        dimension,
        r.previousFrom,
        r.previousTo,
      );
    }
  }
  if (oneOf('explorer', 'trends')) {
    const unit = { daily: 'day', weekly: 'week', monthly: 'month' }[
      query.granularity
    ];
    facets.trendGroups = [
      { $match: dateMatch(r.from, r.to) },
      {
        $group: {
          _id: {
            date: {
              $dateTrunc: {
                date: '$date',
                unit,
                timezone: 'UTC',
                ...(unit === 'week' ? { startOfWeek: 'Monday' } : {}),
              },
            },
            key: dimensionField[query.trendGroupBy],
          },
          amount: { $sum: '$costAmountMinor' },
        },
      },
      { $sort: { '_id.date': 1, '_id.key': 1 } },
      { $limit: 5001 },
    ];
  }
  const branches = ['AWS', 'AZURE', 'GCP'].map((provider) => ({
    case: {
      $in: [
        '$cloudAccountId',
        accounts
          .filter((account) => account.provider === provider)
          .map((account) => account._id),
      ],
    },
    then: provider,
  }));
  return [
    { $match: { ...scope.match, $or: ranges } },
    { $set: { provider: { $switch: { branches, default: 'UNKNOWN' } } } },
    { $facet: facets },
  ];
}

export async function aggregateAnalytics(scope, purpose = 'explorer') {
  let result;
  try {
    [result] = await CostRecord.aggregate(
      buildAnalyticsPipeline(scope, purpose),
    ).option({ maxTimeMS: 15000 });
  } catch (error) {
    if (error.code === 50)
      throw new AppError(
        'Analytics query timed out. Narrow the filters.',
        503,
        'ANALYTICS_TIMEOUT',
      );
    throw error;
  }
  for (const [key, values] of Object.entries(result))
    if (
      (/breakdown_|variance_/.test(key) && values.length > MAX_GROUPS) ||
      (key === 'trendGroups' && values.length > 5000) ||
      (/Daily$/.test(key) && values.length > 20000)
    )
      throw new AppError(
        'Too many analytics categories. Narrow the filters.',
        422,
        'ANALYTICS_LIMIT',
      );
  return result;
}

export function metadata(scope) {
  const r = scope.range;
  return {
    currency: 'USD',
    timezone: 'UTC',
    range: {
      from: utcToday(r.from),
      to: utcToday(r.to),
      days: r.days,
      inclusive: true,
    },
    previousRange: {
      from: utcToday(r.previousFrom),
      to: utcToday(r.previousTo),
      days: r.days,
    },
    generatedAt: scope.now.toISOString(),
    currentDayMayBePartial: r.to >= r.today,
    coverageMethod:
      'Record presence per filtered account/day; provider completeness is not certified.',
    accounts: scope.accounts.map((account) => ({
      id: String(account._id),
      name: account.accountName,
      provider: account.provider,
      sourceType: account.sourceType,
      status: account.status,
    })),
    containsDemo: scope.accounts.some(
      (account) => account.sourceType === 'DEMO',
    ),
  };
}
