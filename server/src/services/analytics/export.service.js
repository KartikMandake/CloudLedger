import { CostRecord } from '../../models/cost-record.model.js';
import { analyticsScope, aggregateAnalytics } from './aggregation.service.js';
import { safeCsvCell, utcToday } from '../../utils/billing.js';
import { decimalUsd } from '../../utils/analytics-money.js';
import { addDays } from '../../utils/analytics-dates.js';
import { AppError } from '../../utils/app-error.js';

export const EXPORT_LIMIT = 5000;
export async function exportAnalytics(workspaceId, query, now = new Date()) {
  const scope = await analyticsScope(workspaceId, query, now);
  let rows;
  if (query.kind === 'records') {
    const records = await CostRecord.find({
      ...scope.match,
      date: { $gte: scope.range.from, $lt: addDays(scope.range.to, 1) },
    })
      .select(
        'date cloudAccountId service region resourceId costAmountMinor currency tags sourceType',
      )
      .sort({ date: 1, _id: 1 })
      .limit(EXPORT_LIMIT + 1)
      .maxTimeMS(15000)
      .lean();
    if (records.length > EXPORT_LIMIT)
      throw new AppError(
        'Detailed exports are limited to 5000 records. Narrow the filters.',
        422,
        'EXPORT_LIMIT',
      );
    const accounts = new Map(
      scope.accounts.map((account) => [String(account._id), account]),
    );
    rows = [
      [
        'date_utc',
        'provider',
        'account_name',
        'service',
        'region',
        'resource',
        'project',
        'team',
        'environment',
        'source_type',
        'cost_amount_minor',
        'cost_usd',
        'currency',
      ],
      ...records.map((record) => [
        utcToday(record.date),
        accounts.get(String(record.cloudAccountId))?.provider,
        accounts.get(String(record.cloudAccountId))?.accountName,
        record.service,
        record.region,
        record.resourceId,
        record.tags?.project || 'Unallocated',
        record.tags?.team || 'Unallocated',
        record.tags?.environment || 'Unallocated',
        record.sourceType,
        record.costAmountMinor,
        decimalUsd(record.costAmountMinor),
        'USD',
      ]),
    ];
  } else {
    // Export the entire bounded group set, not the visual Top-N or paginated table.
    const grouped = await aggregateAnalytics(scope, 'breakdown');
    const names = new Map(
      scope.accounts.map((account) => [
        String(account._id),
        account.accountName,
      ]),
    );
    rows = [
      [
        'period_start_utc',
        'period_end_utc',
        'dimension',
        'category',
        'cost_amount_minor',
        'cost_usd',
        'currency',
      ],
      ...grouped[`breakdown_${query.groupBy}`].map((row) => [
        utcToday(scope.range.from),
        utcToday(scope.range.to),
        query.groupBy,
        query.groupBy === 'account'
          ? names.get(String(row._id))
          : row._id || 'Unallocated',
        row.amount,
        decimalUsd(row.amount),
        'USD',
      ]),
    ];
  }
  return (
    rows.map((row) => row.map(safeCsvCell).join(',')).join('\r\n') + '\r\n'
  );
}
