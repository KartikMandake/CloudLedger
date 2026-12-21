import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { RefreshCw, Compass, Moon, Sun, ArrowRight } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { money } from '../utils/analytics.js';
import { ADVISOR_CATEGORY_LABELS } from '../utils/optimization.js';
import { PriorityBadge } from '../components/optimization/OptimizationUI.jsx';
import { Feedback } from '../components/billing/DataUI.jsx';

export default function AdvisorPage() {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false);
  const category = params.get('category') || '';
  const query = useApiQuery(
    `/advisor/actions${category ? `?category=${category}` : ''}`,
  );

  function selectCategory(next) {
    const p = new URLSearchParams(params);
    if (!next) p.delete('category');
    else p.set('category', next);
    setParams(p);
  }

  const data = query.data;
  const impacts = data?.impacts;

  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Advisor</p>
          <h1 className="room-title">FinOps Advisor</h1>
          <p className="mt-2 text-xs opacity-70">
            Deterministic, read-only prioritized action queue combining budgets,
            anomalies, resource optimizations, and tag coverage (no LLM or
            external API required)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="room-secondary" onClick={query.reload}>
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
      </header>

      {impacts && (
        <section
          aria-label="Separated monetary impacts"
          className="room-panel mb-5 overflow-hidden"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-b border-line px-5 py-4 sm:border-r lg:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Budget variance
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(impacts.budgetVarianceMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Actual overspend across budgets
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 lg:border-b-0 lg:border-r">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Statistical anomaly excess
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(impacts.anomalyExcessMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Open/acknowledged deviations
              </p>
            </div>
            <div className="border-b border-line px-5 py-4 sm:border-r sm:border-b-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Est. monthly savings
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(impacts.estimatedMonthlySavingsMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Non-overlapping resource recs
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                Unallocated tag spend
              </p>
              <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                {money(impacts.unallocatedSpendMinor)}
              </p>
              <p className="mt-1 text-[11px] opacity-65">
                Last 30d missing project tag
              </p>
            </div>
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] opacity-75">
            {impacts.disclaimer}
          </p>
        </section>
      )}

      <div className="room-panel mb-5 flex flex-wrap gap-2 p-4">
        {[
          ['', 'All categories'],
          ...Object.entries(ADVISOR_CATEGORY_LABELS),
        ].map(([key, label]) => (
          <button
            key={key || 'all'}
            className={category === key ? 'room-button' : 'room-secondary'}
            onClick={() => selectCategory(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {query.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Aggregating deterministic advisor signals…
        </p>
      )}
      {query.error && (
        <div className="room-panel p-6">
          <Feedback error={query.error} />
          <button className="room-secondary mt-4" onClick={query.reload}>
            Retry
          </button>
        </div>
      )}

      {data && !data.items.length && (
        <div className="room-panel p-10 text-center">
          <Compass size={24} className="mx-auto opacity-60" />
          <h2 className="mt-3 text-base font-semibold">No actions needed</h2>
          <p className="mt-2 text-sm opacity-70">
            No active budget risks, unresolved anomalies, optimization
            opportunities, or untagged project spend match this view.
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <ul className="space-y-3" aria-label="Advisor actions">
          {data.items.map((item) => (
            <li key={item.id} className="room-panel p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <PriorityBadge priority={item.priority} />
                    <span className="rounded border border-line bg-canvas px-2 py-0.5 text-[10px] font-semibold uppercase">
                      {ADVISOR_CATEGORY_LABELS[item.category] || item.category}
                    </span>
                    {item.impactMinor != null && (
                      <span className="font-mono text-xs font-semibold">
                        {money(item.impactMinor)} ({item.impactType})
                      </span>
                    )}
                  </div>
                  <h2 className="mt-2 text-sm font-semibold">{item.title}</h2>
                  <p className="mt-1 text-xs leading-5 opacity-80">
                    {item.explanation}
                  </p>
                  <p className="mt-2 text-[11px] opacity-65">
                    Suggested: {item.suggestedAction}
                  </p>
                  <p className="mt-1 text-[10px] opacity-60">
                    {item.limitations}
                  </p>
                </div>
                <Link to={item.targetUrl} className="room-secondary shrink-0">
                  Open <ArrowRight size={13} />
                </Link>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
