import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, RefreshCw, Moon, Sun, Archive, Bell } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { budgetApi } from '../services/budgets.js';
import { money } from '../utils/analytics.js';
import { formatUtilization } from '../utils/budgets.js';
import {
  BudgetProgressBar,
  BudgetStatusBadge,
  ForecastRiskBadge,
} from '../components/budgets/BudgetUI.jsx';
import { Feedback, Pagination } from '../components/billing/DataUI.jsx';
import ConfirmDialog from '../components/billing/ConfirmDialog.jsx';

export default function BudgetsPage() {
  const [params, setParams] = useSearchParams();
  const [dark, setDark] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });
  const [archiving, setArchiving] = useState(null);
  const [busy, setBusy] = useState(false);

  const page = Number(params.get('page') || 1);
  const queryString = params.toString();
  const query = useApiQuery(`/budgets${queryString ? `?${queryString}` : ''}`);
  const alertsQuery = useApiQuery('/budget-alerts/unread-count');

  function updateFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value == null || value === '' || value === 'false' || value === 'ALL')
        next.delete(key);
      else next.set(key, String(value));
    }
    setParams(next);
  }

  async function confirmArchive() {
    if (!archiving) return;
    setBusy(true);
    setFeedback({ error: '', message: '' });
    try {
      await budgetApi.archive(archiving.id);
      setFeedback({
        error: '',
        message: `Archived "${archiving.name}". Historical periods and alerts were retained.`,
      });
      setArchiving(null);
      query.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to archive budget.',
        message: '',
      });
    } finally {
      setBusy(false);
    }
  }

  const data = query.data;
  const summary = data?.summary;
  const unreadCount = alertsQuery.data?.unreadCount || 0;

  return (
    <div className="analytics-surface" data-theme={dark ? 'dark' : 'light'}>
      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Budgets</p>
          <h1 className="room-title">Budget management</h1>
          <p className="mt-2 text-xs opacity-70">
            Recurring monthly USD limits evaluated from observed billing records
            (UTC)
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/alerts" className="room-secondary">
            <Bell size={14} /> Alerts
            {unreadCount > 0 ? ` (${unreadCount})` : ''}
          </Link>
          <button
            className="room-secondary"
            onClick={() => {
              query.reload();
              alertsQuery.reload();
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
          <Link to="/budgets/new" className="room-button">
            <Plus size={14} /> Create budget
          </Link>
        </div>
      </header>

      {feedback.error || feedback.message ? (
        <div className="mb-5">
          <Feedback error={feedback.error} message={feedback.message} />
        </div>
      ) : null}

      {summary && (
        <section
          aria-label="Budget summary"
          className="room-panel mb-5 overflow-hidden"
        >
          <div className="grid sm:grid-cols-2 lg:grid-cols-5">
            {[
              [
                'Active budgets',
                summary.activeCount,
                `${summary.activeMonth} UTC`,
              ],
              ['On track', summary.onTrackCount, 'Below warning threshold'],
              ['Warning', summary.warningCount, 'Reached warning threshold'],
              [
                'Reached / exceeded',
                summary.exceededOrReachedCount,
                'At or above limit',
              ],
              [
                'Projected risk',
                summary.projectedRiskCount,
                'Forecast above limit',
              ],
            ].map(([label, value, note]) => (
              <div
                key={label}
                className="min-w-0 border-b border-line px-5 py-4 sm:border-r lg:border-b-0 last:border-0"
              >
                <p className="text-[10px] font-semibold uppercase tracking-wider opacity-65">
                  {label}
                </p>
                <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
                  {value}
                </p>
                <p className="mt-1 text-[11px] opacity-65">{note}</p>
              </div>
            ))}
          </div>
          <p className="border-t border-line px-5 py-3 text-[11px] opacity-75">
            {summary.overlapCaveat}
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
            page: 1,
          });
        }}
        aria-label="Budget filters"
      >
        <label className="analytics-field">
          Search name
          <input
            name="search"
            className="room-input w-48"
            defaultValue={params.get('search') || ''}
            placeholder="Budget name"
          />
        </label>
        <label className="analytics-field">
          Status
          <select
            aria-label="Status"
            className="room-input"
            value={params.get('status') || 'ALL'}
            onChange={(e) => updateFilter({ status: e.target.value, page: 1 })}
          >
            <option value="ALL">All statuses</option>
            <option value="ON_TRACK">On track</option>
            <option value="WARNING">Warning</option>
            <option value="REACHED">Reached</option>
            <option value="EXCEEDED">Exceeded</option>
            <option value="NO_DATA">No data</option>
          </select>
        </label>
        <label className="analytics-field">
          Provider scope
          <select
            aria-label="Provider scope"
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
        <label className="flex items-center gap-2 py-2.5 text-xs">
          <input
            type="checkbox"
            checked={params.get('includeArchived') === 'true'}
            onChange={(e) =>
              updateFilter({
                includeArchived: e.target.checked ? 'true' : null,
                page: 1,
              })
            }
          />
          Include archived
        </label>
        <button className="room-secondary" type="submit">
          Search
        </button>
      </form>

      {query.loading && (
        <p role="status" className="room-panel p-8 text-sm">
          Loading budgets…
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
        <div className="room-panel p-8 text-center">
          <h2 className="text-base font-semibold">No budgets found</h2>
          <p className="mt-2 text-sm opacity-70">
            Create a monthly USD budget to monitor observed spending and receive
            threshold alerts.
          </p>
          <Link to="/budgets/new" className="room-button mt-5">
            <Plus size={14} /> Create budget
          </Link>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <div className="room-panel overflow-x-auto">
            <table className="room-table">
              <thead>
                <tr>
                  <th>Budget &amp; scope</th>
                  <th>Observed vs limit</th>
                  <th>Status &amp; forecast risk</th>
                  <th>Period &amp; unread</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((budget) => {
                  const p = budget.currentPeriod;
                  return (
                    <tr key={budget.id}>
                      <td className="min-w-[200px]">
                        <Link
                          to={`/budgets/${budget.id}`}
                          className="font-semibold text-accent hover:underline"
                        >
                          {budget.name}
                        </Link>
                        {budget.archivedAt && (
                          <span className="ml-2 rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                            Archived
                          </span>
                        )}
                        <p className="mt-1 text-[11px] opacity-70">
                          {budget.scopeLabel}
                        </p>
                      </td>
                      <td className="min-w-[220px]">
                        <div className="mb-1.5 flex items-baseline justify-between gap-2 font-mono text-xs tabular-nums">
                          <span>
                            {p?.observedAmountMinor == null
                              ? 'No data'
                              : money(p.observedAmountMinor)}
                          </span>
                          <span className="opacity-65">
                            / {money(budget.amountMinor)} (
                            {formatUtilization(p?.utilizationBps)})
                          </span>
                        </div>
                        <BudgetProgressBar
                          utilizationBps={p?.utilizationBps}
                          thresholdsBps={
                            p?.thresholdsBps || budget.thresholdsBps
                          }
                          status={p?.status || 'NO_DATA'}
                          label={`${budget.name} utilization`}
                        />
                        {p?.incompleteAccountDays > 0 && (
                          <p className="mt-1 text-[10px] opacity-70">
                            Partial coverage ({p.incompleteAccountDays}{' '}
                            incomplete day
                            {p.incompleteAccountDays === 1 ? '' : 's'})
                          </p>
                        )}
                      </td>
                      <td className="min-w-[160px]">
                        <div className="flex flex-col items-start gap-1.5">
                          <BudgetStatusBadge status={p?.status || 'NO_DATA'} />
                          <ForecastRiskBadge
                            risk={p?.forecastRisk || 'UNAVAILABLE'}
                          />
                        </div>
                      </td>
                      <td className="whitespace-nowrap text-[11px]">
                        <p className="font-mono">
                          {p?.periodKey || budget.startMonth}
                        </p>
                        <p className="mt-1 opacity-70">
                          {p?.daysRemaining ?? '—'} days left
                        </p>
                        {budget.unreadAlertCount > 0 && (
                          <Link
                            to={`/alerts?budgetId=${budget.id}&readState=unread`}
                            className="mt-1 inline-block font-semibold text-accent hover:underline"
                          >
                            {budget.unreadAlertCount} unread alert
                            {budget.unreadAlertCount === 1 ? '' : 's'}
                          </Link>
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="flex flex-wrap gap-2">
                          <Link
                            to={`/budgets/${budget.id}`}
                            className="room-text-button"
                          >
                            View
                          </Link>
                          {!budget.archivedAt && (
                            <>
                              <Link
                                to={`/budgets/${budget.id}/edit`}
                                className="room-text-button"
                              >
                                Edit
                              </Link>
                              <button
                                className="room-text-button text-red-700"
                                onClick={() => setArchiving(budget)}
                              >
                                <Archive size={12} /> Archive
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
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

      <ConfirmDialog
        open={Boolean(archiving)}
        title="Archive budget?"
        onClose={() => setArchiving(null)}
        onConfirm={confirmArchive}
        pending={busy}
        confirmText="Archive budget"
      >
        Archiving <strong>{archiving?.name}</strong> stops future monthly
        evaluations and alerts while preserving all historical periods and
        generated notifications.
      </ConfirmDialog>
    </div>
  );
}
