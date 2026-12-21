import { useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
} from 'recharts';
import { useApiQuery } from '../../hooks/useApiQuery.js';
import { queryPath } from '../../services/billing.js';
import { usd } from '../../utils/billing.js';
import { Pagination, QueryState, StatusBadge } from './DataUI.jsx';

export default function BillingLedger({ accountId, revision }) {
  const [filters, setFilters] = useState({
    from: '',
    to: '',
    search: '',
    page: 1,
  });
  const query = useApiQuery(
    accountId
      ? queryPath('/billing/records', {
          ...filters,
          cloudAccountId: accountId,
        }) + `&limit=25`
      : null,
  );
  // Remounting this component after import refreshes the authoritative ledger.
  const update = (key, value) =>
    setFilters((current) => ({
      ...current,
      [key]: value,
      page: key === 'page' ? value : 1,
    }));
  return (
    <section className="space-y-4" data-revision={revision}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
        <div>
          <p className="room-eyebrow">Stored expenditure</p>
          <h2 className="text-lg font-semibold">Billing records</h2>
        </div>
        <span className="font-mono text-sm font-semibold">
          {query.data ? usd(query.data.totalCostAmountMinor) : '—'} USD
        </span>
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="text-xs text-muted">
          From UTC
          <input
            className="room-input ml-2"
            type="date"
            value={filters.from}
            onChange={(event) => update('from', event.target.value)}
          />
        </label>
        <label className="text-xs text-muted">
          To UTC
          <input
            className="room-input ml-2"
            type="date"
            value={filters.to}
            onChange={(event) => update('to', event.target.value)}
          />
        </label>
        <input
          className="room-input min-w-0 flex-1"
          aria-label="Search billing records"
          placeholder="Search service, region, resource…"
          value={filters.search}
          onChange={(event) => update('search', event.target.value)}
        />
      </div>
      <QueryState
        query={query}
        empty="No stored billing records in the selected date range."
      >
        {query.data?.dailyTotals.length > 1 && (
          <div
            className="room-panel h-44 p-3"
            role="img"
            aria-label="Daily billing costs in USD cents"
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={query.data.dailyTotals}>
                <XAxis dataKey="date" tick={{ fontSize: 10 }} minTickGap={40} />
                <YAxis
                  tick={{ fontSize: 10 }}
                  tickFormatter={(value) => `$${Math.round(value / 100)}`}
                  width={50}
                />
                <Tooltip formatter={(value) => [usd(value), 'USD']} />
                <Area
                  type="linear"
                  dataKey="costAmountMinor"
                  stroke="#087f70"
                  fill="#a6e8cb"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
        <div className="room-panel overflow-x-auto">
          <table className="room-table">
            <thead>
              <tr>
                <th>UTC date</th>
                <th>Service / Region</th>
                <th>Resource / Project</th>
                <th>Source</th>
                <th className="text-right">Amount · USD</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.items.map((record) => (
                <tr key={record.id}>
                  <td className="font-mono">{record.date}</td>
                  <td>
                    {record.service}
                    <span className="mt-1 block font-mono text-[10px] text-muted">
                      {record.region}
                    </span>
                  </td>
                  <td>
                    <span className="block max-w-48 truncate font-mono text-[10px]">
                      {record.resourceId || 'No resource identifier'}
                    </span>
                    <span className="text-[10px] text-muted">
                      {record.tags.project || 'Untagged'} ·{' '}
                      {record.tags.environment || '—'}
                    </span>
                  </td>
                  <td>
                    <StatusBadge
                      status={record.sourceType === 'DEMO' ? 'DEMO' : 'CSV'}
                    />
                  </td>
                  <td className="text-right font-mono font-semibold">
                    {usd(record.costAmountMinor)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pagination
          data={query.data?.pagination}
          page={filters.page}
          onChange={(value) => update('page', value)}
        />
      </QueryState>
    </section>
  );
}
