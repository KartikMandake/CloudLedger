import { useState } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import { Download, ArrowDownUp } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import {
  AnalyticsHeader,
  AnalyticsFilters,
  ActiveFilters,
  QueryFeedback,
  Metric,
  Panel,
} from '../components/analytics/AnalyticsControls.jsx';
import {
  SpendTrend,
  Allocation,
  RankedBars,
  Waterfall,
  Heatmap,
} from '../components/analytics/AnalyticsCharts.jsx';
import { money, percent, dimensions } from '../utils/analytics.js';

function RankedList({ breakdown, onDrill }) {
  return (
    <ul className="divide-y divide-line">
      {breakdown.items.map((row) => (
        <li
          key={
            row.isOther
              ? 'aggregate:other'
              : `group:${row.key ?? 'unallocated'}`
          }
        >
          <button
            className="flex w-full items-center justify-between gap-3 py-3 text-left text-xs disabled:cursor-default"
            onClick={() => onDrill(row)}
            disabled={row.isOther}
          >
            <span className="min-w-0 break-words">
              {row.label}
              {row.isOther && ' (remaining groups)'}
            </span>
            <span className="shrink-0 text-right font-mono">
              {money(row.amountMinor)}
              <small className="mt-1 block opacity-60">
                {row.contributionBps == null
                  ? '—'
                  : `${(row.contributionBps / 100).toFixed(2)}%`}
              </small>
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
export default function AnalyticsPage({ investigation = false }) {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false),
    [cumulative, setCumulative] = useState(false),
    [exportState, setExportState] = useState('');
  const query = useApiQuery(`/analytics/explorer?${params}`);
  const navigate = useNavigate();
  const group = params.get('groupBy') || 'service';
  function update(values) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(values)) {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next);
  }
  function drill(dimension, row) {
    if (row.isOther) return;
    const next = new URLSearchParams(params),
      field = dimension === 'account' ? 'cloudAccountId' : dimension;
    next.delete('page');
    next.delete(`${field}Missing`);
    if (row.key == null && ['project', 'team', 'environment'].includes(field)) {
      next.delete(field);
      next.set(`${field}Missing`, 'true');
    } else if (row.key != null) next.set(field, row.key);
    navigate(`/analytics/investigate?${next}`);
  }
  async function download(kind) {
    setExportState('Preparing CSV export…');
    const filters = new URLSearchParams(params);
    filters.set('kind', kind);
    try {
      const base = (import.meta.env.VITE_API_BASE_URL || '/api').replace(
        /\/$/,
        '',
      );
      const response = await fetch(`${base}/analytics/export?${filters}`, {
        credentials: 'include',
        signal: AbortSignal.timeout(20000),
      });
      if (!response.ok) {
        const payload = await response.json();
        throw new Error(payload.message || 'Export failed.');
      }
      const url = URL.createObjectURL(await response.blob()),
        anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `cloudledger-${kind}.csv`;
      anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setExportState('CSV exported with the active filters.');
    } catch (error) {
      setExportState(error.message || 'Unable to export CSV.');
    }
  }
  const data = query.data,
    s = data?.summary,
    breakdown = data?.breakdowns[group],
    table = breakdown?.table;
  const comparison = data?.comparison[params.get('trendGroupBy') || 'provider'];
  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <AnalyticsHeader
        title={investigation ? 'Cost explorer investigation' : 'Cost explorer'}
        dark={dark}
        setDark={setDark}
        reload={query.reload}
        containsDemo={data?.meta.containsDemo}
      />
      <AnalyticsFilters
        params={params}
        update={update}
        accounts={data?.meta.accounts}
      />
      <ActiveFilters params={params} update={update} />
      <QueryFeedback query={query} />
      {data && (
        <>
          <p className="mb-4 text-[11px] opacity-70">
            {data.meta.range.from} – {data.meta.range.to} UTC · Compared with{' '}
            {data.meta.previousRange.from} – {data.meta.previousRange.to} (
            {data.meta.range.days} days each)
          </p>
          <section aria-label="Expenditure summary" className="room-panel mb-5">
            <div className="grid sm:grid-cols-2 xl:grid-cols-4">
              <Metric
                label="Observed total"
                value={money(s.totalAmountMinor)}
                note={`${s.recordCount.toLocaleString()} billing records`}
              />
              <Metric
                label="Previous equal-duration period"
                value={money(s.previousAmountMinor)}
                note={`${s.previousAvailableBillingDays} observed UTC days`}
              />
              <Metric
                label="Observed change"
                value={money(s.absoluteChangeMinor)}
                note={percent(s.percentageChangeBps)}
              />
              <Metric
                label="Average observed daily spend"
                value={money(s.averageDailyAmountMinor)}
                note={`${s.availableBillingDays} observed / ${data.meta.range.days} selected UTC days`}
              />
            </div>
            <div className="border-t border-line px-5 py-3 text-xs">
              <strong>
                {s.missingBillingDays} missing days · {s.incompleteAccountDays}{' '}
                days without observations for every selected account.
              </strong>{' '}
              {data.meta.currentDayMayBePartial &&
                'Current UTC day may be partial.'}{' '}
              Percent change is unavailable when the prior total is zero or
              unobserved.
            </div>
          </section>
          {s.totalAmountMinor == null && (
            <div className="room-panel mb-5 p-6">
              <h2 className="font-semibold">
                No billing observations match this view
              </h2>
              <p className="mt-2 text-sm opacity-70">
                Try another range or import billing data. Missing observations
                are not confirmed zero expenditure.
              </p>
              <Link className="room-text-button mt-4" to="/cloud-accounts">
                Manage accounts and demo data
              </Link>
            </div>
          )}
          <div
            className={`mb-5 grid gap-5 ${investigation ? 'xl:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]' : ''}`}
          >
            <Panel
              title={`${data.trends.granularity} multi-cloud spend (UTC)`}
              action={
                <label className="flex items-center gap-2 text-[11px]">
                  <input
                    type="checkbox"
                    checked={cumulative}
                    onChange={(e) => setCumulative(e.target.checked)}
                  />{' '}
                  Cumulative
                </label>
              }
            >
              <div className="mb-4 flex flex-wrap gap-3">
                <label className="analytics-field">
                  Granularity
                  <select
                    aria-label="Granularity"
                    className="room-input"
                    value={params.get('granularity') || 'daily'}
                    onChange={(e) => update({ granularity: e.target.value })}
                  >
                    {['daily', 'weekly', 'monthly'].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="analytics-field">
                  Trend grouping
                  <select
                    aria-label="Trend grouping"
                    className="room-input"
                    value={params.get('trendGroupBy') || 'provider'}
                    onChange={(e) => update({ trendGroupBy: e.target.value })}
                  >
                    <option value="provider">Provider</option>
                    <option value="service">Service</option>
                  </select>
                </label>
              </div>
              <SpendTrend trends={data.trends} cumulative={cumulative} />
              <p className="text-[11px] opacity-70">
                Missing dates and missing provider/service observations remain
                gaps. Weekly buckets start Monday. Boundary buckets contain only
                the selected UTC dates.
              </p>
            </Panel>
            {investigation && (
              <Panel title="Slice summary">
                <Metric
                  label="Selected observed expenditure"
                  value={money(s.totalAmountMinor)}
                />
                <dl className="analytics-method px-5">
                  <dt>Comparable prior period</dt>
                  <dd className="font-mono">
                    {money(s.previousAmountMinor)} · change{' '}
                    {money(s.absoluteChangeMinor)} (
                    {percent(s.percentageChangeBps)})
                  </dd>
                  <dt>Largest service contribution to selected total</dt>
                  <dd>
                    {data.breakdowns.service.items[0]?.label ||
                      'No observations'}{' '}
                    ·{' '}
                    {data.breakdowns.service.items[0]?.contributionBps == null
                      ? '—'
                      : `${(data.breakdowns.service.items[0].contributionBps / 100).toFixed(2)}%`}
                  </dd>
                </dl>
                <Metric
                  label="Current calendar MTD"
                  value={money(s.monthToDateAmountMinor)}
                  note="Same dimension filters; current day may be partial"
                />
                <Metric
                  label="Peak observed UTC day"
                  value={money(s.highestDay?.amountMinor)}
                  note={s.highestDay?.date || 'No observations'}
                />
                <p className="mt-4 text-xs opacity-70">
                  {s.uniqueServices} services · {s.contributingProviders.length}{' '}
                  providers · {s.contributingAccounts} accounts. Observed
                  associations do not establish root causes.
                </p>
              </Panel>
            )}
          </div>
          <div className="mb-5 grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <Panel
              title="Allocation treemap"
              action={
                <label className="analytics-field">
                  Group by
                  <select
                    className="room-input"
                    aria-label="Breakdown dimension"
                    value={group}
                    onChange={(e) =>
                      update({ groupBy: e.target.value, page: null })
                    }
                  >
                    {dimensions.map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
              }
            >
              <Allocation
                items={breakdown.items}
                onDrill={(row) => drill(group, row)}
              />
              <p className="mt-2 text-[11px] opacity-70">
                Top {params.get('topN') || 8} + Other reconcile exactly to
                observed total. Select a group to inspect; Other is an
                aggregate.
              </p>
            </Panel>
            <Panel title="Ranked services">
              <RankedBars
                items={data.breakdowns.service.items}
                onDrill={(row) => drill('service', row)}
              />
              <RankedList
                breakdown={data.breakdowns.service}
                onDrill={(row) => drill('service', row)}
              />
            </Panel>
          </div>
          {investigation && (
            <div className="mb-5 grid gap-5 lg:grid-cols-3">
              {['project', 'team', 'environment'].map((d) => (
                <Panel
                  key={d}
                  title={`${d[0].toUpperCase() + d.slice(1)} drilldown`}
                >
                  <RankedList
                    breakdown={data.breakdowns[d]}
                    onDrill={(row) => drill(d, row)}
                  />
                </Panel>
              ))}
            </div>
          )}
          <div className="mb-5 grid gap-5 lg:grid-cols-2 2xl:grid-cols-[1fr_1.5fr_1fr]">
            <Panel title="Region breakdown">
              <RankedList
                breakdown={data.breakdowns.region}
                onDrill={(row) => drill('region', row)}
              />
            </Panel>
            <Panel title={`${comparison.dimension} period variance`}>
              <Waterfall comparison={comparison} />
              {comparison.available && (
                <ul className="mt-4 space-y-2 text-xs">
                  {comparison.changes.slice(0, 5).map((row) => (
                    <li key={row.key}>
                      <button
                        className="flex w-full justify-between gap-2 text-left"
                        onClick={() => drill(comparison.dimension, row)}
                      >
                        <span>{row.label}</span>
                        <span className="font-mono">
                          {money(row.changeAmountMinor)} ·{' '}
                          {percent(row.percentageChangeBps)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title="UTC expenditure heatmap">
              <Heatmap
                days={data.heatmap.days}
                onDate={(date) =>
                  update({ preset: 'custom', from: date, to: date, page: null })
                }
              />
            </Panel>
          </div>
          <Panel
            title={
              investigation
                ? 'Grouped attribution ledger'
                : 'Grouped expenditure ledger'
            }
            action={
              <span className="text-[10px] uppercase opacity-65">
                USD · {group}
              </span>
            }
          >
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <label className="analytics-field">
                Top groups
                <select
                  className="room-input"
                  value={params.get('topN') || '8'}
                  onChange={(e) => update({ topN: e.target.value, page: null })}
                >
                  {[3, 5, 8, 12, 20].map((n) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button
                className="room-secondary"
                onClick={() => download('breakdown')}
              >
                <Download size={14} /> Export breakdown
              </button>
              <button
                className="room-secondary"
                onClick={() => download('records')}
              >
                <Download size={14} /> Export records
              </button>
              <p role="status" className="text-xs">
                {exportState}
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="room-table">
                <thead>
                  <tr>
                    {[
                      ['name', 'Group'],
                      ['amount', 'Observed USD'],
                    ].map(([sort, label]) => (
                      <th
                        key={sort}
                        aria-sort={
                          (params.get('sortBy') || 'amount') === sort
                            ? params.get('order') === 'asc'
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                      >
                        <button
                          className="inline-flex items-center gap-2"
                          onClick={() =>
                            update({
                              sortBy: sort,
                              order:
                                (params.get('sortBy') || 'amount') === sort &&
                                params.get('order') !== 'asc'
                                  ? 'asc'
                                  : 'desc',
                              page: null,
                            })
                          }
                        >
                          {label}
                          <ArrowDownUp size={12} />
                        </button>
                      </th>
                    ))}
                    <th>Share</th>
                    <th>Records</th>
                  </tr>
                </thead>
                <tbody>
                  {table.items.map((row) => (
                    <tr key={row.key ?? 'unallocated'}>
                      <td>
                        <button
                          className="room-text-button"
                          onClick={() => drill(group, row)}
                        >
                          {row.label}
                        </button>
                      </td>
                      <td className="font-mono">{money(row.amountMinor)}</td>
                      <td>
                        {row.contributionBps == null
                          ? '—'
                          : `${(row.contributionBps / 100).toFixed(2)}%`}
                      </td>
                      <td>{row.recordCount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3 text-xs">
              <span>
                {table.pagination.total} groups · Page {table.pagination.page} /{' '}
                {Math.max(1, table.pagination.pages)}
              </span>
              <div className="flex gap-2">
                <button
                  className="room-secondary"
                  disabled={table.pagination.page <= 1}
                  onClick={() =>
                    update({ page: String(table.pagination.page - 1) })
                  }
                >
                  Previous
                </button>
                <button
                  className="room-secondary"
                  disabled={table.pagination.page >= table.pagination.pages}
                  onClick={() =>
                    update({ page: String(table.pagination.page + 1) })
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </Panel>
          <footer className="mt-5 text-[11px] opacity-65">
            <p>
              {data.meta.coverageMethod} All metrics use the active workspace
              and dimension filters.
            </p>
            <p className="mt-1">
              Generated {data.meta.generatedAt} ·{' '}
              {data.meta.containsDemo
                ? 'Contains synthetic demo billing.'
                : 'Imported billing observations.'}
            </p>
          </footer>
        </>
      )}
    </div>
  );
}
