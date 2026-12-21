import { useState } from 'react';
import { Link } from 'react-router-dom';
import { RefreshCw, Moon, Sun, ArrowRight } from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useAuth } from '../hooks/useAuth.js';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { money, percent, providerColor } from '../utils/analytics.js';
import { formatUtilization } from '../utils/budgets.js';
import { ADVISOR_CATEGORY_LABELS } from '../utils/optimization.js';
import {
  BudgetStatusBadge,
  ForecastRiskBadge,
} from '../components/budgets/BudgetUI.jsx';
import { SeverityBadge } from '../components/anomalies/AnomalyUI.jsx';
import { PriorityBadge } from '../components/optimization/OptimizationUI.jsx';
import { Feedback, ProviderBadge } from '../components/billing/DataUI.jsx';
import DemoOnboarding from '../components/dashboard/DemoOnboarding.jsx';

const axisMoney = (v) => `$${Math.round(v / 100).toLocaleString('en-US')}`;

export default function DashboardPage() {
  const { user } = useAuth();
  const [dark, setDark] = useState(false);
  const query = useApiQuery('/dashboard/overview');
  const data = query.data;

  const s = data?.spendingSummary;
  const forecast = data?.forecastSummary;
  const budgets = data?.budgetHealth;
  const anomalies = data?.anomalySummary;
  const optimization = data?.optimizationSummary;
  const advisor = data?.advisorActions;

  return (
    <div
      className="analytics-surface space-y-6"
      data-theme={dark ? 'dark' : 'light'}
    >
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Overview</p>
          <h1 className="room-title">Welcome, {user.displayName}.</h1>
          <p className="mt-1 text-xs opacity-70">
            Executive FinOps overview · USD · UTC
            {data?.dataSourceSummary?.label
              ? ` · ${data.dataSourceSummary.label}`
              : ''}
          </p>
          {data?.asOf && (
            <p className="mt-1 font-mono text-[10px] opacity-60">
              As of {new Date(data.asOf).toISOString()}
            </p>
          )}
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

      {query.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Loading executive dashboard…
        </p>
      )}
      {query.error && (
        <div className="room-panel p-6">
          <Feedback error={query.error} />
          <button className="room-secondary mt-4" onClick={query.reload}>
            Retry dashboard
          </button>
        </div>
      )}

      {data?.workspaceSummary?.isEmpty && (
        <DemoOnboarding onComplete={query.reload} />
      )}

      {data && !data.workspaceSummary.isEmpty && (
        <>
          <section
            aria-label="Executive KPIs"
            className="room-panel overflow-hidden"
          >
            <div className="grid sm:grid-cols-2 xl:grid-cols-4">
              <div className="border-b border-line p-5 sm:border-r xl:border-b-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  Observed MTD spend
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                  {s ? money(s.totalAmountMinor) : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] opacity-70">
                  {s
                    ? `vs prior equal-duration: ${percent(s.percentageChangeBps)}`
                    : 'Analytics module unavailable'}
                </p>
              </div>
              <div className="border-b border-line p-5 xl:border-b-0 xl:border-r">
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  Forecasted month-end
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                  {forecast?.available
                    ? money(forecast.forecastAmountMinor)
                    : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] opacity-70">
                  {forecast?.available
                    ? `7d complete run-rate (${data.activeMonth} UTC)`
                    : 'Insufficient complete-day coverage'}
                </p>
              </div>
              <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  Est. monthly resource savings
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                  {optimization
                    ? money(optimization.estimatedMonthlySavingsMinor)
                    : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] opacity-70">
                  {optimization
                    ? `${optimization.activeCount} active recs · conditional, non-overlapping`
                    : 'Optimization unavailable'}
                </p>
              </div>
              <div className="p-5">
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  Open valid anomalies
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                  {anomalies ? anomalies.openCount : 'Unavailable'}
                </p>
                <p className="mt-1 text-[11px] opacity-70">
                  {anomalies
                    ? `${anomalies.highOrCriticalCount} high/critical · statistical excess`
                    : 'Anomalies unavailable'}
                </p>
              </div>
            </div>
            <p className="border-t border-line px-5 py-2.5 text-[11px] opacity-70">
              {data.dataCoverage?.currentDayMayBePartial
                ? 'Current UTC day may be partial. '
                : ''}
              Monetary metrics reflect distinct scopes (MTD spend, month-end
              forecast, conditional resource savings, and statistical anomaly
              excess) and are never combined into a single total.
            </p>
          </section>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Multi-cloud daily spend (last 30 UTC days)</h2>
                <Link
                  to="/analytics?preset=last30"
                  className="room-text-button"
                >
                  Cost Explorer <ArrowRight size={12} />
                </Link>
              </div>
              <div className="p-4">
                {data.spendingTrend?.points?.length ? (
                  <div
                    className="analytics-chart"
                    role="img"
                    aria-label="Multi-cloud daily expenditure chart over the last 30 UTC days; missing days are gaps"
                  >
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.spendingTrend.points}>
                        <CartesianGrid
                          stroke="var(--analytics-line)"
                          vertical={false}
                        />
                        <XAxis
                          dataKey="date"
                          tickFormatter={(v) => v.slice(5)}
                          minTickGap={30}
                          tick={{ fill: 'var(--analytics-ink)', fontSize: 10 }}
                        />
                        <YAxis
                          tickFormatter={axisMoney}
                          width={68}
                          tick={{ fill: 'var(--analytics-ink)', fontSize: 10 }}
                        />
                        <Tooltip
                          formatter={(value) => money(value)}
                          contentStyle={{
                            background: 'var(--analytics-panel)',
                            color: 'var(--analytics-ink)',
                            border: '1px solid var(--analytics-line)',
                            fontSize: 11,
                          }}
                        />
                        <Legend />
                        {(data.spendingTrend.series || []).map((ser, i) => (
                          <Area
                            key={ser.id}
                            name={ser.label}
                            dataKey={ser.id}
                            stackId="spend"
                            stroke={providerColor(ser.label, i)}
                            fill={providerColor(ser.label, i)}
                            fillOpacity={0.7}
                            connectNulls={false}
                            isAnimationActive={false}
                          />
                        ))}
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="py-10 text-center text-xs opacity-70">
                    No billing trend observations available.
                  </p>
                )}
              </div>
            </section>

            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Providers &amp; top services (MTD)</h2>
                <Link
                  to="/analytics?preset=currentMonth"
                  className="room-text-button"
                >
                  Explore <ArrowRight size={12} />
                </Link>
              </div>
              <div className="space-y-4 p-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                    Provider distribution
                  </p>
                  <ul className="mt-2 divide-y divide-line text-xs">
                    {(data.providerBreakdown?.items || []).map((row) => (
                      <li
                        key={row.label}
                        className="flex items-center justify-between py-2"
                      >
                        <Link
                          to={`/analytics/investigate?preset=currentMonth&provider=${encodeURIComponent(row.key || '')}`}
                          className="font-medium hover:underline"
                        >
                          {row.label}
                        </Link>
                        <span className="font-mono">
                          {money(row.amountMinor)}{' '}
                          <span className="opacity-60">
                            (
                            {row.contributionBps == null
                              ? '—'
                              : `${(row.contributionBps / 100).toFixed(1)}%`}
                            )
                          </span>
                        </span>
                      </li>
                    ))}
                    {!(data.providerBreakdown?.items || []).length && (
                      <li className="py-2 opacity-65">No MTD provider data.</li>
                    )}
                  </ul>
                </div>

                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                    Top cost-driving services
                  </p>
                  <ul className="mt-2 divide-y divide-line text-xs">
                    {(data.topServices || []).slice(0, 5).map((row) => (
                      <li
                        key={row.isOther ? 'other' : row.key}
                        className="flex items-center justify-between py-2"
                      >
                        {row.isOther ? (
                          <span>{row.label}</span>
                        ) : (
                          <Link
                            to={`/analytics/investigate?preset=currentMonth&service=${encodeURIComponent(row.key || '')}`}
                            className="hover:underline"
                          >
                            {row.label}
                          </Link>
                        )}
                        <span className="font-mono">
                          {money(row.amountMinor)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          </div>

          <div className="grid gap-5 lg:grid-cols-2">
            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Budget health ({data.activeMonth} UTC)</h2>
                <Link to="/budgets" className="room-text-button">
                  Budgets <ArrowRight size={12} />
                </Link>
              </div>
              <div className="space-y-3 p-4 text-xs">
                {budgets ? (
                  <>
                    <div className="flex flex-wrap gap-3 font-mono text-[11px]">
                      <span>Active: {budgets.summary.activeCount}</span>
                      <span>On track: {budgets.summary.onTrackCount}</span>
                      <span>Warning: {budgets.summary.warningCount}</span>
                      <span>
                        Exceeded: {budgets.summary.exceededOrReachedCount}
                      </span>
                      <span>
                        Proj. risk: {budgets.summary.projectedRiskCount}
                      </span>
                    </div>
                    <p className="text-[11px] opacity-65">
                      {budgets.summary.overlapCaveat}
                    </p>
                    <ul className="divide-y divide-line">
                      {budgets.attentionItems.map((b) => (
                        <li
                          key={b.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <Link
                            to={`/budgets/${b.id}`}
                            className="font-medium text-accent hover:underline"
                          >
                            {b.name}
                          </Link>
                          <div className="flex items-center gap-2">
                            <span className="font-mono">
                              {formatUtilization(
                                b.currentPeriod?.utilizationBps,
                              )}
                            </span>
                            <BudgetStatusBadge
                              status={b.currentPeriod?.status || 'NO_DATA'}
                            />
                            <ForecastRiskBadge
                              risk={
                                b.currentPeriod?.forecastRisk || 'UNAVAILABLE'
                              }
                            />
                          </div>
                        </li>
                      ))}
                      {!budgets.attentionItems.length && (
                        <li className="py-2 opacity-65">
                          No budgets configured yet.
                        </li>
                      )}
                    </ul>
                  </>
                ) : (
                  <p className="opacity-70">Budget summary unavailable.</p>
                )}
              </div>
            </section>

            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Anomaly monitoring</h2>
                <Link to="/anomalies" className="room-text-button">
                  Anomalies <ArrowRight size={12} />
                </Link>
              </div>
              <div className="space-y-3 p-4 text-xs">
                {anomalies ? (
                  <>
                    <p className="font-mono text-[11px]">
                      Open: {anomalies.openCount} · High/Critical:{' '}
                      {anomalies.highOrCriticalCount} · Est. excess:{' '}
                      {money(anomalies.estimatedExcessMinor)}
                    </p>
                    <ul className="divide-y divide-line">
                      {(anomalies.recentValid || []).slice(0, 4).map((a) => (
                        <li
                          key={a.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                        >
                          <div className="flex items-center gap-2">
                            <ProviderBadge provider={a.provider} />
                            <Link
                              to={`/anomalies/${a.id}`}
                              className="font-medium text-accent hover:underline"
                            >
                              {a.service} · {a.date}
                            </Link>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono">
                              +{money(a.excessAmountMinor)}
                            </span>
                            <SeverityBadge severity={a.severity} />
                          </div>
                        </li>
                      ))}
                      {!(anomalies.recentValid || []).length && (
                        <li className="py-2 opacity-65">
                          No active valid anomalies.
                        </li>
                      )}
                    </ul>
                  </>
                ) : (
                  <p className="opacity-70">Anomaly summary unavailable.</p>
                )}
              </div>
            </section>

            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Resource optimization</h2>
                <Link to="/recommendations" className="room-text-button">
                  Recommendations <ArrowRight size={12} />
                </Link>
              </div>
              <div className="space-y-3 p-4 text-xs">
                {optimization ? (
                  <>
                    <p className="font-mono text-[11px]">
                      Savings:{' '}
                      {money(optimization.estimatedMonthlySavingsMinor)}
                      /mo · Active: {optimization.activeCount} · Review-only:{' '}
                      {optimization.unquantifiedCount}
                    </p>
                    <ul className="divide-y divide-line">
                      {(optimization.topRecommendations || [])
                        .slice(0, 4)
                        .map((r) => (
                          <li
                            key={r.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                          >
                            <Link
                              to={`/recommendations/${r.id}`}
                              className="min-w-0 flex-1 truncate font-medium text-accent hover:underline"
                            >
                              {r.title}
                            </Link>
                            <span className="font-mono">
                              {r.estimatedMonthlySavingsMinor == null
                                ? 'Review'
                                : `${money(r.estimatedMonthlySavingsMinor)}/mo`}
                            </span>
                          </li>
                        ))}
                      {!(optimization.topRecommendations || []).length && (
                        <li className="py-2 opacity-65">
                          No active recommendations. Initialize demo resources
                          to explore.
                        </li>
                      )}
                    </ul>
                  </>
                ) : (
                  <p className="opacity-70">
                    Optimization summary unavailable.
                  </p>
                )}
              </div>
            </section>

            <section className="room-panel">
              <div className="room-panel-heading">
                <h2>Priority FinOps Advisor actions</h2>
                <Link to="/advisor" className="room-text-button">
                  Advisor <ArrowRight size={12} />
                </Link>
              </div>
              <div className="space-y-3 p-4 text-xs">
                {advisor ? (
                  <>
                    <p className="text-[11px] opacity-65">
                      Deterministic read-only queue · monetary impacts kept
                      separate.
                    </p>
                    <ul className="divide-y divide-line">
                      {(advisor.items || []).slice(0, 4).map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-start justify-between gap-2 py-2.5"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <PriorityBadge priority={item.priority} />
                              <span className="text-[10px] uppercase opacity-70">
                                {ADVISOR_CATEGORY_LABELS[item.category]}
                              </span>
                            </div>
                            <Link
                              to={item.targetUrl}
                              className="mt-1 block font-medium text-accent hover:underline"
                            >
                              {item.title}
                            </Link>
                          </div>
                          {item.impactMinor != null && (
                            <span className="font-mono text-[11px]">
                              {money(item.impactMinor)}
                            </span>
                          )}
                        </li>
                      ))}
                      {!(advisor.items || []).length && (
                        <li className="py-2 opacity-65">No actions needed.</li>
                      )}
                    </ul>
                  </>
                ) : (
                  <p className="opacity-70">Advisor unavailable.</p>
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
