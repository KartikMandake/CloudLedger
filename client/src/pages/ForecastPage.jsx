import { useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useApiQuery } from '../hooks/useApiQuery.js';
import {
  AnalyticsHeader,
  AnalyticsFilters,
  ActiveFilters,
  QueryFeedback,
  Metric,
  Panel,
} from '../components/analytics/AnalyticsControls.jsx';
import { ForecastChart } from '../components/analytics/AnalyticsCharts.jsx';
import { money } from '../utils/analytics.js';

export default function ForecastPage() {
  const [params, setParams] = useSearchParams(),
    [dark, setDark] = useState(false);
  const filters = new URLSearchParams(params);
  filters.set('preset', 'currentMonth');
  filters.delete('from');
  filters.delete('to');
  const query = useApiQuery(`/analytics/forecast?${filters}`),
    data = query.data,
    f = data?.forecast;
  function update(values) {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(values)) {
      if (v == null || v === '') next.delete(k);
      else next.set(k, v);
    }
    setParams(next);
  }
  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <AnalyticsHeader
        title="Forecast"
        dark={dark}
        setDark={setDark}
        reload={query.reload}
        containsDemo={data?.meta.containsDemo}
      />
      <AnalyticsFilters
        params={params}
        update={update}
        accounts={data?.meta.accounts}
        forecast
      />
      <ActiveFilters params={params} update={update} />
      <QueryFeedback query={query} />
      {f && (
        <>
          <section
            aria-label="Forecast summary"
            className="room-panel mb-5 grid sm:grid-cols-2 xl:grid-cols-4"
          >
            <Metric
              label="Observed current MTD"
              value={money(f.observedMonthToDateAmountMinor)}
              note={`Partial current UTC day: ${money(f.currentDayObservedAmountMinor)}`}
            />
            <Metric
              label="Complete-day MTD used by model"
              value={money(f.completedDayMonthToDateAmountMinor)}
              note="Today is excluded from model inputs"
            />
            <Metric
              label="Projected end-of-month estimate"
              value={money(f.forecastAmountMinor)}
              note={`${f.remainingCalendarDays} remaining days, including full today`}
            />
            <Metric
              label="Previous full calendar month"
              value={money(f.previousMonthAmountMinor)}
              note={`${f.previousMonth.from} – ${f.previousMonth.to}; observed total, no MTD percent comparison`}
            />
          </section>
          {!f.available && (
            <div
              className="room-panel mb-5 border-l-4 border-l-amber-600 p-5"
              role="status"
            >
              <h2 className="font-semibold">
                Forecast unavailable — insufficient coverage
              </h2>
              <p className="mt-2 text-sm">
                Requires 7 consecutive covered UTC days and observations for
                every elapsed month day across the selected accounts. Import
                missing records or narrow the filters.
              </p>
              <Link to="/billing/import" className="room-text-button mt-3">
                Import billing records
              </Link>
            </div>
          )}
          <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(250px,1fr)]">
            <Panel
              title={`Cumulative spend trajectory · ${f.month.from.slice(0, 7)} UTC`}
            >
              <ForecastChart forecast={f} />
              <p className="mt-3 text-xs opacity-70">
                Solid: observed ledger, including separately identified partial
                today. Dashed: estimate from completed-day MTD. Missing dates
                remain gaps.
              </p>
            </Panel>
            <Panel title="Methodology & coverage">
              <p className="analytics-badge">
                {f.available ? 'Estimate available' : 'Insufficient coverage'}
              </p>
              <dl className="analytics-method">
                <dt>Input window</dt>
                <dd>
                  {f.window.from} – {f.window.to} UTC
                </dd>
                <dt>Recent coverage</dt>
                <dd>
                  {f.coverage.observedWindowDays} / 7 days observed for all
                  selected accounts
                </dd>
                <dt>Missing elapsed month days</dt>
                <dd>{f.coverage.missingElapsedMonthDays.length}</dd>
                <dt>Daily run rate</dt>
                <dd className="font-mono">
                  {money(f.dailyRunRateAmountMinor)}
                </dd>
                <dt>Estimated remaining expenditure</dt>
                <dd className="font-mono">
                  {money(f.estimatedRemainingAmountMinor)}
                </dd>
                <dt>Formula</dt>
                <dd>{f.explanation}</dd>
                <dt>Generated</dt>
                <dd className="break-words font-mono text-[10px]">
                  {f.generatedAt}
                </dd>
              </dl>
            </Panel>
          </div>
          <Panel title="Forecast assumptions and limitations" className="mt-5">
            <ul className="space-y-2 text-xs opacity-80">
              {f.limitations.map((l) => (
                <li key={l}>• {l}</li>
              ))}
            </ul>
            {!f.available && (
              <p className="mt-4 break-words text-xs">
                Missing recent UTC days:{' '}
                {f.coverage.missingWindowDays.join(', ') || 'None'}. Missing
                elapsed-month UTC days:{' '}
                {f.coverage.missingElapsedMonthDays.join(', ') || 'None'}.
              </p>
            )}
            <p className="mt-4 text-[11px] opacity-65">
              {f.method} ·{' '}
              {data.meta.containsDemo
                ? 'Contains synthetic demo observations.'
                : 'Based on imported billing observations.'}
            </p>
          </Panel>
        </>
      )}
    </div>
  );
}
