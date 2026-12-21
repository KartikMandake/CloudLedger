import { useState } from 'react';
import { Link2, Moon, Sun, RefreshCw } from 'lucide-react';
import { Link } from 'react-router-dom';

const filterFields = [
  'provider',
  'cloudAccountId',
  'service',
  'region',
  'project',
  'team',
  'environment',
  'sourceType',
];
export function AnalyticsHeader({
  title,
  dark,
  setDark,
  reload,
  containsDemo,
}) {
  const [notice, setNotice] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice('View link copied. Workspace access is still required.');
    } catch {
      setNotice('Copy the current browser address to share this view.');
    }
  }
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div>
        <p className="room-eyebrow">FinOps Control Room / Analytics</p>
        <h1 className="room-title">
          {title}{' '}
          {containsDemo && <span className="analytics-badge">Demo data</span>}
        </h1>
        <p className="mt-2 text-xs opacity-70">
          Observed ledger expenditure · USD · UTC
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button className="room-secondary" onClick={copy}>
          <Link2 size={14} /> Share view
        </button>
        <button className="room-secondary" onClick={reload}>
          <RefreshCw size={14} /> Refresh
        </button>
        <button
          className="room-secondary"
          aria-label={dark ? 'Use light theme' : 'Use dark theme'}
          onClick={() => setDark(!dark)}
        >
          {dark ? <Sun size={15} /> : <Moon size={15} />}
        </button>
      </div>
      {notice && (
        <p role="status" className="w-full text-xs">
          {notice}
        </p>
      )}
    </header>
  );
}

export function AnalyticsFilters({
  params,
  update,
  accounts = [],
  forecast = false,
}) {
  function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    values.excludeArchived = values.excludeArchived ? 'true' : null;
    for (const tag of ['project', 'team', 'environment']) {
      values[`${tag}Missing`] = values[tag] === '__unallocated' ? 'true' : null;
      if (values[`${tag}Missing`]) values[tag] = null;
    }
    if (forecast) {
      values.preset = 'currentMonth';
      values.from = null;
      values.to = null;
    } else if (values.preset !== 'custom') {
      values.from = null;
      values.to = null;
    }
    update({ ...values, page: null });
  }
  return (
    <form
      key={params.toString()}
      onSubmit={submit}
      className="room-panel mb-5 p-4"
      aria-label="Analytics filters"
    >
      <div className="flex flex-wrap items-end gap-3">
        {!forecast && (
          <>
            <label className="analytics-field">
              UTC period
              <select
                name="preset"
                className="room-input"
                defaultValue={params.get('preset') || 'last30'}
              >
                {[
                  ['last7', 'Last 7 days'],
                  ['last30', 'Last 30 days'],
                  ['last90', 'Last 90 days'],
                  ['currentMonth', 'Current month'],
                  ['previousMonth', 'Previous month'],
                  ['custom', 'Custom UTC range'],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <label className="analytics-field">
              From (custom)
              <input
                type="date"
                name="from"
                className="room-input"
                defaultValue={params.get('from') || ''}
              />
            </label>
            <label className="analytics-field">
              To (custom)
              <input
                type="date"
                name="to"
                className="room-input"
                defaultValue={params.get('to') || ''}
              />
            </label>
          </>
        )}
        {forecast && (
          <p className="text-xs">
            Forecast always uses the current UTC calendar month.
          </p>
        )}
        {filterFields.map((field) => (
          <label className="analytics-field" key={field}>
            {field === 'cloudAccountId'
              ? 'Account'
              : field === 'sourceType'
                ? 'Source'
                : field[0].toUpperCase() + field.slice(1)}
            {['provider', 'cloudAccountId', 'sourceType'].includes(field) ? (
              <select
                className="room-input max-w-48"
                aria-label={
                  field === 'cloudAccountId'
                    ? 'Account'
                    : field === 'sourceType'
                      ? 'Source'
                      : 'Provider'
                }
                name={field}
                defaultValue={params.get(field) || ''}
              >
                <option value="">All</option>
                {(field === 'provider'
                  ? ['AWS', 'AZURE', 'GCP'].map((v) => [v, v])
                  : field === 'sourceType'
                    ? [
                        ['DEMO', 'Demo'],
                        ['CSV', 'CSV import'],
                      ]
                    : accounts.map((a) => [
                        a.id,
                        `${a.name}${a.status === 'ARCHIVED' ? ' (archived)' : ''}`,
                      ])
                ).map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="room-input w-32"
                name={field}
                maxLength={
                  field === 'service' ? 120 : field === 'region' ? 64 : 80
                }
                defaultValue={
                  params.has(`${field}Missing`)
                    ? '__unallocated'
                    : params.get(field) || ''
                }
                placeholder={
                  ['project', 'team', 'environment'].includes(field)
                    ? 'All / __unallocated'
                    : 'Exact match'
                }
              />
            )}
          </label>
        ))}
        <label className="flex items-center gap-2 py-3 text-xs">
          <input
            type="checkbox"
            name="excludeArchived"
            defaultChecked={params.get('excludeArchived') === 'true'}
          />{' '}
          Exclude archived
        </label>
        <button className="room-button">Apply filters</button>
      </div>
      <p className="mt-3 text-[11px] opacity-70">
        Tag filters accept an exact value or __unallocated. Archived history is
        included by default.
      </p>
    </form>
  );
}

export function ActiveFilters({ params, update }) {
  const entries = filterFields.flatMap((key) =>
    params.has(`${key}Missing`)
      ? [[`${key}Missing`, `${key}: Unallocated`]]
      : params.get(key)
        ? [
            [
              key,
              `${key === 'cloudAccountId' ? 'Account' : key}: ${params.get(key)}`,
            ],
          ]
        : [],
  );
  return (
    <nav
      aria-label="Analytics drilldown"
      className="mb-5 flex flex-wrap items-center gap-2 text-xs"
    >
      <Link to="/analytics" className="room-text-button">
        All expenditure
      </Link>
      {entries.map(([key, label]) => (
        <button
          key={key}
          className="analytics-chip"
          onClick={() => update({ [key]: null, page: null })}
          aria-label={`Remove ${label}`}
        >
          {label} ×
        </button>
      ))}
      {entries.length > 0 && (
        <button
          className="room-text-button"
          onClick={() =>
            update(
              Object.fromEntries(
                [
                  ...filterFields,
                  ...['project', 'team', 'environment'].map(
                    (t) => `${t}Missing`,
                  ),
                  'page',
                ].map((k) => [k, null]),
              ),
            )
          }
        >
          Reset drilldown
        </button>
      )}
    </nav>
  );
}

export function QueryFeedback({ query }) {
  if (query.loading)
    return (
      <p className="room-panel p-8 text-sm" role="status">
        Calculating ledger analytics…
      </p>
    );
  if (query.error)
    return (
      <div className="room-panel p-6">
        <p role="alert">{query.error}</p>
        <button className="room-secondary mt-4" onClick={query.reload}>
          Retry analytics
        </button>
        <Link className="room-text-button ml-4" to="/analytics">
          Reset view
        </Link>
      </div>
    );
  return null;
}

export function Metric({ label, value, note }) {
  return (
    <div className="min-w-0 border-line px-5 py-4 sm:border-r last:border-0">
      <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
        {label}
      </p>
      <p className="mt-2 break-words font-mono text-xl font-semibold tabular-nums lg:text-2xl">
        {value}
      </p>
      {note && <p className="mt-2 text-[11px] opacity-70">{note}</p>}
    </div>
  );
}
export function Panel({ title, children, action, className = '' }) {
  return (
    <section className={`room-panel ${className}`}>
      <div className="room-panel-heading">
        <h2>{title}</h2>
        {action}
      </div>
      <div className="min-w-0 p-4">{children}</div>
    </section>
  );
}
