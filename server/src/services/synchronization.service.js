import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import { CloudAccount } from '../models/cloud-account.model.js';
import { CostRecord } from '../models/cost-record.model.js';
import { SyncLog } from '../models/sync-log.model.js';
import { requireAccount } from './cloud-account.service.js';
import { providerAdapters } from './providers/index.js';
import { evaluateWorkspaceBudgetsSafe } from './budget-evaluation.service.js';
import { detectWorkspaceAnomaliesSafe } from './anomaly-detection.service.js';
import { utcToday } from '../utils/billing.js';
import { addDays } from '../utils/analytics-dates.js';
import { AppError } from '../utils/app-error.js';

export const LEASE_MS = 5 * 60 * 1000;
export const logDto = (log) => ({
  id: String(log._id),
  cloudAccountId: String(log.cloudAccountId),
  provider: log.provider,
  sourceType: log.sourceType,
  syncType: log.syncType,
  status: log.status,
  startedAt: log.startedAt,
  completedAt: log.completedAt,
  recordsProcessed: log.recordsProcessed,
  recordsInserted: log.recordsInserted,
  recordsUpdated: log.recordsUpdated,
  recordsSkipped: log.recordsSkipped,
  errorSummary: log.errorSummary,
});

export async function classifyRecords(workspaceId, accountId, parsed, session) {
  const existing = await CostRecord.find({
    workspaceId,
    cloudAccountId: accountId,
    sourceKey: { $in: parsed.records.map((record) => record.sourceKey) },
  })
    .select('sourceKey costAmountMinor')
    .session(session || null)
    .lean();
  const amounts = new Map(
    existing.map((record) => [record.sourceKey, record.costAmountMinor]),
  );
  const conflicts = parsed.records
    .filter(
      (record) =>
        amounts.has(record.sourceKey) &&
        amounts.get(record.sourceKey) !== record.costAmountMinor,
    )
    .map((record) => ({
      row: record.row,
      field: 'cost',
      message:
        'An existing daily record has a different amount; existing expenditure will not be overwritten.',
    }));
  const fresh = parsed.records.filter(
    (record) => !amounts.has(record.sourceKey),
  );
  return {
    fresh,
    conflicts,
    skipped:
      parsed.records.length -
      fresh.length -
      conflicts.length +
      (parsed.duplicatesInFile || 0),
  };
}

export async function synchronize({
  workspaceId,
  accountId,
  syncType = 'DEMO_MANUAL',
  upload,
  adapter,
}) {
  const account = await requireAccount(workspaceId, accountId, {
    active: true,
  });
  if ((syncType === 'CSV_IMPORT') !== (account.sourceType === 'CSV'))
    throw new AppError(
      'CSV accounts update through billing imports; demo sync is only available for demo accounts.',
      409,
      'SOURCE_MISMATCH',
    );
  const token = randomUUID();
  const startedAt = new Date();
  const locked = await CloudAccount.findOneAndUpdate(
    {
      _id: accountId,
      workspaceId,
      status: { $ne: 'ARCHIVED' },
      $or: [{ syncLock: null }, { lockExpiresAt: { $lte: startedAt } }],
    },
    {
      $set: {
        syncLock: token,
        lockExpiresAt: new Date(startedAt.getTime() + LEASE_MS),
        status: 'SYNCING',
      },
    },
    { returnDocument: 'after' },
  );
  if (!locked)
    throw new AppError(
      'Synchronization is already running for this account. Try again when it completes.',
      409,
      'SYNC_BUSY',
    );
  let log;
  let recordsProcessed = 0;
  try {
    await SyncLog.updateMany(
      {
        workspaceId,
        cloudAccountId: accountId,
        status: 'RUNNING',
        startedAt: { $lte: new Date(startedAt.getTime() - LEASE_MS) },
      },
      {
        $set: {
          status: 'FAILED',
          completedAt: startedAt,
          errorSummary: 'The synchronization lease expired before completion.',
        },
      },
    );
    log = await SyncLog.create({
      workspaceId,
      cloudAccountId: accountId,
      provider: account.provider,
      sourceType: account.sourceType,
      syncType,
      status: 'RUNNING',
      startedAt,
    });
    const loaded = await (
      adapter || providerAdapters[account.sourceType]
    ).loadRecords(account, upload);
    const parsed = Array.isArray(loaded)
      ? {
          records: loaded,
          totalRows: loaded.length,
          duplicatesInFile: 0,
          errors: [],
        }
      : loaded;
    recordsProcessed = parsed.totalRows;
    const result = await mongoose.connection.transaction(async (session) => {
      const fenced = await CloudAccount.updateOne(
        {
          _id: accountId,
          workspaceId,
          syncLock: token,
          lockExpiresAt: { $gt: new Date() },
          status: 'SYNCING',
        },
        {
          $set: {
            status: 'READY',
            syncLock: null,
            lockExpiresAt: null,
            lastSyncAt: new Date(),
          },
        },
        { session },
      );
      if (!fenced.modifiedCount)
        throw new AppError(
          'The synchronization lease expired. Retry the operation.',
          409,
          'SYNC_LEASE_EXPIRED',
        );
      const classified = await classifyRecords(
        workspaceId,
        account._id,
        parsed,
        session,
      );
      if (parsed.errors.length || classified.conflicts.length)
        throw new AppError(
          'The entire import was rejected. Review invalid or conflicting rows in a new preview.',
          422,
          'IMPORT_INVALID',
        );
      if (classified.fresh.length)
        await CostRecord.insertMany(
          classified.fresh.map((record) => {
            const payload = {
              ...record,
              workspaceId,
              cloudAccountId: account._id,
            };
            delete payload.row;
            return payload;
          }),
          { session },
        );
      const counts = {
        recordsProcessed: parsed.totalRows,
        recordsInserted: classified.fresh.length,
        recordsUpdated: 0,
        recordsSkipped: classified.skipped,
      };
      const completed = await SyncLog.findOneAndUpdate(
        { _id: log._id, workspaceId, status: 'RUNNING' },
        { $set: { ...counts, status: 'SUCCEEDED', completedAt: new Date() } },
        { session, returnDocument: 'after' },
      );
      return {
        log: logDto(completed),
        freshDates: classified.fresh.map((r) => utcToday(r.date)),
      };
    });
    console.info(
      JSON.stringify({
        event: 'sync.completed',
        syncLogId: result.log.id,
        accountId: String(accountId),
        status: result.log.status,
        recordsInserted: result.log.recordsInserted,
        recordsSkipped: result.log.recordsSkipped,
      }),
    );
    await evaluateWorkspaceBudgetsSafe(workspaceId, { reason: syncType });
    if (result.freshDates.length > 0) {
      const todayStr = utcToday();
      const completedDates = result.freshDates
        .filter((d) => d < todayStr)
        .sort();
      if (completedDates.length > 0) {
        const yesterday = utcToday(
          addDays(new Date(`${todayStr}T00:00:00.000Z`), -1),
        );
        const maxAffected = utcToday(
          addDays(
            new Date(
              `${completedDates[completedDates.length - 1]}T00:00:00.000Z`,
            ),
            28,
          ),
        );
        const to = maxAffected < yesterday ? maxAffected : yesterday;
        const from = completedDates[0] <= to ? completedDates[0] : to;
        await detectWorkspaceAnomaliesSafe(workspaceId, {
          reason: syncType,
          from,
          to,
          cloudAccountId: accountId,
        });
      }
    }
    return result.log;
  } catch (error) {
    const safeMessage =
      error instanceof AppError
        ? error.message
        : 'Synchronization failed. Retry a demo sync or preview the CSV file again.';
    if (log)
      await SyncLog.updateOne(
        { _id: log._id, workspaceId, status: 'RUNNING' },
        {
          $set: {
            status: 'FAILED',
            completedAt: new Date(),
            errorSummary: safeMessage,
            recordsProcessed,
          },
        },
      );
    await CloudAccount.updateOne(
      { _id: accountId, workspaceId, syncLock: token },
      { $set: { syncLock: null, lockExpiresAt: null, status: 'ERROR' } },
    );
    console.error(
      JSON.stringify({
        event: 'sync.failed',
        accountId: String(accountId),
        code: error instanceof AppError ? error.code : 'SYNC_FAILED',
      }),
    );
    if (error instanceof AppError) throw error;
    throw new AppError(
      'Synchronization failed. Review synchronization history and try again.',
      503,
      'SYNC_FAILED',
    );
  }
}
