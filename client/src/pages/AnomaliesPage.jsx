import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw, Moon, Sun, Activity } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { anomalyApi } from '../services/anomalies.js';
import { money } from '../utils/analytics.js';
import { formatRelativePct } from '../utils/anomalies.js';
import {
  AnomalyStatusBadge,
  SeverityBadge,
} from '../components/anomalies/AnomalyUI.jsx';
import {
  Feedback,
  Pagination,
  ProviderBadge,
} from '../components/billing/DataUI.jsx';

export default function AnomaliesPage() {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  const page = Number(params.get('page') || 1);
  const qs = params.toString();
  const listQuery = useApiQuery(`/anomalies${qs ? `?${qs}` : ''}`);
  const summaryParams = new URLSearchParams();
  for (const key of ['from', 'to', 'provider', 'cloudAccountId', 'service']) {
    if (params.get(key)) summaryParams.set(key, params.get(key));
  }
  const summaryQs = summaryParams.toString();
  const summaryQuery = useApiQuery(
    `/anomalies/summary${summaryQs ? `?${summaryQs}` : ''}`,
  );

  function updateFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || value === 'ALL') next.delete(key);
      else next.set(key, String(value));
    }
    setParams(next);
  }

  async function evaluateNow() {
    setEvaluating(true);
    setFeedback({ error: '', message: '' });
    try {
      const result = await anomalyApi.evaluate({});
      setFeedback({
        error: '',
        message: `Evaluated ${result.evaluatedDates} completed UTC day${result.evaluatedDates === 1 ? '' : 's'} across ${result.seriesEvaluated} account-service series. Detected ${result.anomaliesDetected} (${result.anomaliesCreated} new).`,
      });
      listQuery.reload();
      summaryQuery.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Anomaly evaluation failed.',
        message: '',
      });
    } finally {
      setEvaluating(false);
    }
  }

  const data = listQuery.data;
  const summary = summaryQuery.data;

  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Anomalies</p>
          <h1 className="room-title">Anomaly detection</h1>
          <p className="mt-2 text-xs opacity-70">
            Rolling 28-day median &amp; MAD upward spend spikes (UTC completed
            days; demo data clearly labeled in account sources)
          </p>
          {summary?.latestEvaluatedAt && (
            <p className="mt-1 font-mono text-[10px] opacity-60">
              Last evaluated:{' '}
              {new Date(summary.latestEvaluatedAt).toISOString()}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            className="room-secondary"
            onClick={() => {
              listQuery.reload();
              summaryQuery.reload();
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="room-secondary"
            aria-label={dark ? 'Use light theme' : 'Use dark theme'}
            onClick={() => setDark(!dark)}
          >
            {dark ? <Sun size={15} /> : <Moon size={15} />}
          </button>
          <button
            className="room-button"
            disabled={evaluating}
            onClick={evaluateNow}
          >
            <Activity size={14} />
            {evaluating ? 'Evaluating…' : 'Evaluate now'}
          </button>
        </div>
      </header>

      {feedback.error || feedback.message ? (
        <div className="mb-5">
          <Feedback error={feedback.error} message={feedback.message} />
        </div>
      ) : null}

      {summary && (
        <section
          aria-label="Anomaly summary"
          className="room-panel mb-5 overflow-hidden"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-b border-line px-5 py-4 sm:border-r lg:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Open anomalies
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.openCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                {summary.total} total matching
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 lg:border-b-0 lg:border-r">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                High &amp; critical
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.highOrCriticalCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Excess ≥ $150.00 above median
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 sm:border-r sm:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Estimated statistical excess
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(summary.estimatedExcessMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Deviation estimate, not guaranteed savings
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Acknowledged / resolved
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.acknowledgedCount} / {summary.resolvedCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                {summary.dismissedCount} dismissed
              </p>
            </div>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] opacity-75">
            {summary.excessLabel} Observed anomalies indicate unusual spending
            patterns, not verified operational root causes.
          </p>
        </section>
      )}

      <form
        className="room-panel mb-5 flex flex-wrap items-end gap-3 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          updateFilter({
            search: String(form.get('search') || '').trim(),
            from: String(form.get('from') || '').trim(),
            to: String(form.get('to') || '').trim(),
            page: 1,
          });
        }}
        aria-label="Anomaly filters"
      >
        <label className="analytics-field">
          From (UTC)
          <input
            type="date"
            name="from"
            className="room-input"
            defaultValue={params.get('from') || ''}
          />
        </label>
        <label className="analytics-field">
          To (UTC)
          <input
            type="date"
            name="to"
            className="room-input"
            defaultValue={params.get('to') || ''}
          />
        </label>
        <label className="analytics-field">
          Provider
          <select
            aria-label="Provider"
            className="room-input"
            value={params.get('provider') || ''}
            onChange={(e) =>
              updateFilter({ provider: e.target.value, page: 1 })
            }
          >
            <option value="">All providers</option>
            <option value="AWS">AWS</option>
            <option value="AZURE">Azure</option>
            <option value="GCP">GCP</option>
          </select>
        </label>
        <label className="analytics-field">
          Severity
          <select
            aria-label="Severity"
            className="room-input"
            value={params.get('severity') || ''}
            onChange={(e) =>
              updateFilter({ severity: e.target.value, page: 1 })
            }
          >
            <option value="">All severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
        </label>
        <label className="analytics-field">
          Status
          <select
            aria-label="Status"
            className="room-input"
            value={params.get('status') || ''}
            onChange={(e) => updateFilter({ status: e.target.value, page: 1 })}
          >
            <option value="">All statuses</option>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="RESOLVED">Resolved</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </label>
        <label className="analytics-field">
          Search service
          <input
            name="search"
            className="room-input w-40"
            defaultValue={params.get('search') || ''}
            placeholder="e.g., EC2"
          />
        </label>
        <button className="room-secondary" type="submit">
          Apply
        </button>
      </form>

      {listQuery.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Loading anomalies…
        </p>
      )}
      {listQuery.error && (
        <div className="room-panel p-6">
          <Feedback error={listQuery.error} />
          <button className="room-secondary mt-4" onClick={listQuery.reload}>
            Retry
          </button>
        </div>
      )}

      {data && !data.items.length && (
        <div className="room-panel p-10 text-center">
          <Activity size={24} className="mx-auto opacity-60" />
          <h2 className="mt-3 text-base font-semibold">
            No anomalies detected for this view
          </h2>
          <p className="mt-2 text-sm opacity-70">
            Anomalies require at least 14 observed eligible historical UTC days
            and meaningful upward monetary and statistical deviation. Click
            Evaluate now after importing or initializing billing data.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="room-panel overflow-x-auto">
            <table className="room-table">
              <thead>
                <tr>
                  <th>Date (UTC)</th>
                  <th>Provider &amp; account</th>
                  <th>Service</th>
                  <th>Actual</th>
                  <th>Expected median</th>
                  <th>Excess</th>
                  <th>% increase</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="font-mono whitespace-nowrap">{item.date}</td>
                    <td className="min-w-[140px]">
                      <div className="flex items-center gap-2">
                        <ProviderBadge provider={item.provider} />
                        <span className="truncate text-xs">
                          {item.accountName}
                        </span>
                      </div>
                    </td>
                    <td className="font-semibold">{item.service}</td>
                    <td className="font-mono whitespace-nowrap">
                      {money(item.actualAmountMinor)}
                    </td>
                    <td className="font-mono whitespace-nowrap opacity-80">
                      {item.expectedDisplay}
                    </td>
                    <td className="font-mono font-semibold whitespace-nowrap">
                      {item.excessDisplay}
                    </td>
                    <td className="font-mono whitespace-nowrap text-[11px]">
                      {formatRelativePct(item.relativeIncreaseBps)}
                    </td>
                    <td>
                      <SeverityBadge severity={item.severity} />
                    </td>
                    <td>
                      <div className="flex flex-col items-start gap-1">
                        <AnomalyStatusBadge status={item.status} />
                        {!item.latestDetectionValid && (
                          <span className="text-[10px] opacity-65">
                            No longer anomalous
                          </span>
                        )}
                      </div>
                    </td>
                    <td>
                      <Link
                        to={`/anomalies/${item.id}`}
                        className="room-text-button"
                      >
                        Investigate
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination
            data={data.pagination}
            page={page}
            onChange={(next) => updateFilter({ page: next })}
          />
        </>
      )}
    </div>
  );
}
