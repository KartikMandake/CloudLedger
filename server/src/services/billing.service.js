import { CostRecord } from '../models/cost-record.model.js';
import { CloudAccount } from '../models/cloud-account.model.js';
import { SyncLog } from '../models/sync-log.model.js';
import { requireAccount, escapeSearch } from './cloud-account.service.js';
import { providerAdapters } from './providers/index.js';
import { classifyRecords, logDto } from './synchronization.service.js';
import { billingDate, safeTotal, utcToday } from '../utils/billing.js';
import { AppError } from '../utils/app-error.js';

export const recordDto = (record) => ({
  id: String(record._id),
  cloudAccountId: String(record.cloudAccountId),
  date: utcToday(record.date),
  service: record.service,
  region: record.region,
  resourceId: record.resourceId,
  costAmountMinor: record.costAmountMinor,
  currency: record.currency,
  tags: record.tags,
  sourceType: record.sourceType,
});

export async function previewImport(workspaceId, upload) {
  const account = await requireAccount(workspaceId, upload.cloudAccountId, {
    active: true,
  });
  if (account.sourceType !== 'CSV')
    throw new AppError(
      'Select a CSV account for billing imports.',
      409,
      'SOURCE_MISMATCH',
    );
  const parsed = await providerAdapters.CSV.loadRecords(account, upload);
  const classified = await classifyRecords(workspaceId, account._id, parsed);
  const errors = [...parsed.errors, ...classified.conflicts];
  const incoming = new Set(classified.fresh.map((record) => record.sourceKey));
  const conflicting = new Set(classified.conflicts.map((error) => error.row));
  return {
    canConfirm: errors.length === 0,
    summary: {
      totalRows: parsed.totalRows,
      recordsToInsert: classified.fresh.length,
      duplicatesInFile: parsed.duplicatesInFile,
      recordsToSkip: classified.skipped,
      invalidRows: new Set(parsed.errors.map((error) => error.row)).size,
      conflicts: classified.conflicts.length,
    },
    columns: parsed.columns,
    rows: parsed.records.slice(0, 50).map((record) => ({
      row: record.row,
      date: utcToday(record.date),
      service: record.service,
      region: record.region,
      resourceId: record.resourceId,
      costAmountMinor: record.costAmountMinor,
      currency: 'USD',
      tags: record.tags,
      status: conflicting.has(record.row)
        ? 'CONFLICT'
        : incoming.has(record.sourceKey)
          ? 'NEW'
          : 'UNCHANGED',
    })),
    errors,
    previewLimit: 50,
  };
}

async function accountFilter(workspaceId, query) {
  if (query.cloudAccountId)
    await requireAccount(workspaceId, query.cloudAccountId);
  const filter = { workspaceId };
  if (query.cloudAccountId) filter._id = query.cloudAccountId;
  if (query.provider) filter.provider = query.provider;
  if (query.sourceType) filter.sourceType = query.sourceType;
  return CloudAccount.find(filter).distinct('_id');
}

export async function listBillingRecords(workspaceId, query) {
  const to = query.to || utcToday();
  const from = query.from || utcToday(new Date(Date.now() - 89 * 86400000));
  let start, end;
  try {
    start = billingDate(from);
    end = billingDate(to);
  } catch {
    throw new AppError(
      'Use valid UTC dates no later than today.',
      400,
      'INVALID_DATE_RANGE',
    );
  }
  if (end < start || end - start > 365 * 86400000)
    throw new AppError(
      'Choose a billing range of at most 366 days in chronological order.',
      400,
      'INVALID_DATE_RANGE',
    );
  const ids = await accountFilter(workspaceId, query);
  const filter = {
    workspaceId,
    cloudAccountId: { $in: ids },
    date: { $gte: start, $lte: end },
  };
  for (const key of ['service', 'region'])
    if (query[key]) filter[key] = query[key];
  if (query.search)
    filter.$or = ['service', 'region', 'resourceId'].map((field) => ({
      [field]: { $regex: escapeSearch(query.search), $options: 'i' },
    }));
  const [records, total, aggregate] = await Promise.all([
    CostRecord.find(filter)
      .sort({ date: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    CostRecord.countDocuments(filter),
    CostRecord.aggregate([
      { $match: filter },
      { $group: { _id: '$date', amount: { $sum: '$costAmountMinor' } } },
      { $sort: { _id: 1 } },
    ]),
  ]);
  return {
    items: records.map(recordDto),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
    currency: 'USD',
    totalCostAmountMinor: safeTotal(
      aggregate.reduce((sum, row) => safeTotal(sum + row.amount), 0),
    ),
    dailyTotals: aggregate.map((row) => ({
      date: utcToday(row._id),
      costAmountMinor: safeTotal(row.amount),
    })),
    range: { from, to },
  };
}

export async function listSyncLogs(workspaceId, query) {
  const ids = await accountFilter(workspaceId, query);
  const filter = { workspaceId, cloudAccountId: { $in: ids } };
  if (query.status) filter.status = query.status;
  const [logs, total] = await Promise.all([
    SyncLog.find(filter)
      .sort({ startedAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    SyncLog.countDocuments(filter),
  ]);
  const accounts = await CloudAccount.find({
    workspaceId,
    _id: { $in: logs.map((log) => log.cloudAccountId) },
  })
    .select('accountName status')
    .lean();
  const names = new Map(
    accounts.map((account) => [String(account._id), account]),
  );
  return {
    items: logs.map((log) => ({
      ...logDto(log),
      accountName:
        names.get(String(log.cloudAccountId))?.accountName ||
        'Archived account',
      canRetry:
        log.status === 'FAILED' &&
        log.sourceType === 'DEMO' &&
        names.get(String(log.cloudAccountId))?.status !== 'ARCHIVED',
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}
