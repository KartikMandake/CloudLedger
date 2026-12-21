import { randomUUID } from 'node:crypto';
import { CloudAccount } from '../models/cloud-account.model.js';
import { CostRecord } from '../models/cost-record.model.js';
import { AppError } from '../utils/app-error.js';
import { safeTotal } from '../utils/billing.js';

export const escapeSearch = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const accountDto = (account, amount = 0) => ({
  id: String(account._id),
  accountName: account.accountName,
  provider: account.provider,
  sourceType: account.sourceType,
  status: account.status,
  lastSyncAt: account.lastSyncAt,
  createdAt: account.createdAt,
  updatedAt: account.updatedAt,
  monthlyCostAmountMinor: safeTotal(amount),
  currency: 'USD',
});

export async function requireAccount(
  workspaceId,
  id,
  { active = false, session } = {},
) {
  const account = await CloudAccount.findOne({ _id: id, workspaceId })
    .select('+demoSeed')
    .session(session || null);
  if (!account)
    throw new AppError('Cloud account not found.', 404, 'ACCOUNT_NOT_FOUND');
  if (active && account.status === 'ARCHIVED')
    throw new AppError(
      'Archived accounts cannot be changed or synchronized.',
      409,
      'ACCOUNT_ARCHIVED',
    );
  return account;
}

export async function monthlyTotals(workspaceId, accountIds) {
  const now = new Date();
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
  const totals = await CostRecord.aggregate([
    {
      $match: {
        workspaceId,
        cloudAccountId: { $in: accountIds },
        date: { $gte: from, $lt: to },
      },
    },
    {
      $group: { _id: '$cloudAccountId', amount: { $sum: '$costAmountMinor' } },
    },
  ]);
  return new Map(totals.map((row) => [String(row._id), safeTotal(row.amount)]));
}

export async function createAccount(workspaceId, input) {
  const account = await CloudAccount.create({
    ...input,
    workspaceId,
    ...(input.sourceType === 'DEMO' ? { demoSeed: `v1:${randomUUID()}` } : {}),
  });
  return accountDto(account);
}

export async function listAccounts(workspaceId, query) {
  const filter = { workspaceId };
  for (const key of ['provider', 'sourceType'])
    if (query[key]) filter[key] = query[key];
  if (query.status !== 'ALL') filter.status = query.status;
  if (query.search)
    filter.accountName = { $regex: escapeSearch(query.search), $options: 'i' };
  const [accounts, total] = await Promise.all([
    CloudAccount.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit),
    CloudAccount.countDocuments(filter),
  ]);
  const totals = await monthlyTotals(
    workspaceId,
    accounts.map((account) => account._id),
  );
  return {
    items: accounts.map((account) =>
      accountDto(account, totals.get(account.id) || 0),
    ),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
  };
}

export async function getAccount(workspaceId, id) {
  const account = await requireAccount(workspaceId, id);
  const totals = await monthlyTotals(workspaceId, [account._id]);
  return accountDto(account, totals.get(account.id) || 0);
}

export async function changeAccount(workspaceId, id, changes) {
  const current = await requireAccount(workspaceId, id, {
    active: changes.status !== 'ARCHIVED',
  });
  if (current.status === 'ARCHIVED' && changes.status === 'ARCHIVED')
    return getAccount(workspaceId, id);
  const account = await CloudAccount.findOneAndUpdate(
    { _id: id, workspaceId, syncLock: null, status: { $ne: 'ARCHIVED' } },
    { $set: changes },
    { returnDocument: 'after', runValidators: true },
  );
  if (!account)
    throw new AppError(
      'Wait for synchronization to finish before changing this account.',
      409,
      'SYNC_BUSY',
    );
  return getAccount(workspaceId, id);
}
