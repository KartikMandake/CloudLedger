import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw, Moon, Sun, SlidersHorizontal } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { optimizationApi } from '../services/optimization.js';
import { money } from '../utils/analytics.js';
import { CATEGORY_LABELS } from '../utils/optimization.js';
import {
  PriorityBadge,
  RecStatusBadge,
} from '../components/optimization/OptimizationUI.jsx';
import {
  Feedback,
  Pagination,
  ProviderBadge,
} from '../components/billing/DataUI.jsx';

export default function RecommendationsPage() {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  const page = Number(params.get('page') || 1);
  const qs = params.toString();
  const listQuery = useApiQuery(`/recommendations${qs ? `?${qs}` : ''}`);
  const summaryQuery = useApiQuery('/recommendations/summary');

  function updateFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) {
      if (!v) next.delete(k);
      else next.set(k, String(v));
    }
    setParams(next);
  }

  async function evaluateNow() {
    setEvaluating(true);
    setFeedback({ error: '', message: '' });
    try {
      const result = await optimizationApi.evaluate({});
      setFeedback({
        error: '',
        message: `Evaluated ${result.resourcesEvaluated} resources (${result.observationsEvaluated} telemetry rows). Valid: ${result.recommendationsValid}, New: ${result.recommendationsCreated}.`,
      });
      listQuery.reload();
      summaryQuery.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Evaluation failed.',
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
          <p className="room-eyebrow">FinOps Control Room / Optimization</p>
          <h1 className="room-title">Optimization recommendations</h1>
          <p className="mt-2 text-xs opacity-70">
            Deterministic idle-compute, rightsizing, and unattached-storage
            rules with mutually exclusive savings deduplication
          </p>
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
            <SlidersHorizontal size={14} />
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
          aria-label="Optimization summary"
          className="room-panel mb-5 overflow-hidden"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-b border-line px-5 py-4 sm:border-r lg:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Est. monthly savings
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(summary.estimatedMonthlySavingsMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Conditional, non-overlapping ({summary.quantifiedCount} counted)
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 lg:border-b-0 lg:border-r">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Active recommendations
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.activeCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Valid OPEN &amp; ACCEPTED
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 sm:border-r sm:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Alternatives excluded
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.alternativesExcludedCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Prevented double counting
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Review-only / applied
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {summary.unquantifiedCount} / {summary.userReportedAppliedCount}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Unquantified / user-reported
              </p>
            </div>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] opacity-75">
            {summary.savingsDisclaimer}
          </p>
        </section>
      )}

      <div className="room-panel mb-5 flex flex-wrap items-end gap-3 p-4">
        <label className="analytics-field">
          Category
          <select
            aria-label="Category"
            className="room-input"
            value={params.get('category') || ''}
            onChange={(e) =>
              updateFilter({ category: e.target.value, page: 1 })
            }
          >
            <option value="">All categories</option>
            <option value="IDLE_COMPUTE">Idle compute</option>
            <option value="RIGHTSIZING">Rightsizing</option>
            <option value="UNATTACHED_STORAGE">Unattached storage</option>
          </select>
        </label>
        <label className="analytics-field">
          Priority
          <select
            aria-label="Priority"
            className="room-input"
            value={params.get('priority') || ''}
            onChange={(e) =>
              updateFilter({ priority: e.target.value, page: 1 })
            }
          >
            <option value="">All priorities</option>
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
            <option value="ACCEPTED">Accepted</option>
            <option value="APPLIED">Applied</option>
            <option value="DISMISSED">Dismissed</option>
          </select>
        </label>
      </div>

      {listQuery.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Loading recommendations…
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
          <h2 className="text-base font-semibold">No recommendations found</h2>
          <p className="mt-2 text-sm opacity-70">
            Initialize demo resources on{' '}
            <Link to="/resources" className="text-accent underline">
              Resources
            </Link>{' '}
            and click <strong>Evaluate now</strong>.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="room-panel overflow-x-auto">
            <table className="room-table">
              <thead>
                <tr>
                  <th>Recommendation</th>
                  <th>Provider / resource</th>
                  <th>Category</th>
                  <th>Priority</th>
                  <th>Conditional savings</th>
                  <th>Overlap</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((r) => (
                  <tr key={r.id}>
                    <td className="min-w-[200px]">
                      <Link
                        to={`/recommendations/${r.id}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        {r.title}
                      </Link>
                      <p className="mt-1 font-mono text-[10px] opacity-65">
                        {r.ruleId} · {r.dataQuality}
                      </p>
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <ProviderBadge provider={r.provider} />
                        <span className="text-xs">{r.resourceName}</span>
                      </div>
                    </td>
                    <td className="text-xs">
                      {CATEGORY_LABELS[r.category] || r.category}
                    </td>
                    <td>
                      <PriorityBadge priority={r.priority} />
                    </td>
                    <td className="font-mono text-xs whitespace-nowrap">
                      {r.estimatedMonthlySavingsMinor == null
                        ? 'Review only'
                        : `${money(r.estimatedMonthlySavingsMinor)}/mo`}
                    </td>
                    <td className="text-[10px]">
                      {r.includedInSavingsTotal ? (
                        <span className="rounded bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-800">
                          Included
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-slate-600">
                          Excluded (alt/review)
                        </span>
                      )}
                    </td>
                    <td>
                      <RecStatusBadge status={r.status} />
                    </td>
                    <td>
                      <Link
                        to={`/recommendations/${r.id}`}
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
