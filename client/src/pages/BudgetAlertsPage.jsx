import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCheck, Check, RefreshCw, Bell } from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { budgetApi } from '../services/budgets.js';
import { money } from '../utils/analytics.js';
import { formatBps, formatUtilization } from '../utils/budgets.js';
import { BudgetStatusBadge } from '../components/budgets/BudgetUI.jsx';
import { Feedback, Pagination } from '../components/billing/DataUI.jsx';

export default function BudgetAlertsPage() {
  const [params, setParams] = useSearchParams();
  const [feedback, setFeedback] = useState({ error: '', message: '' });
  const [busyId, setBusyId] = useState(null);
  const [markingAll, setMarkingAll] = useState(false);

  const page = Number(params.get('page') || 1);
  const readState = params.get('readState') || 'all';
  const query = useApiQuery(
    `/budget-alerts${params.toString() ? `?${params.toString()}` : ''}`,
  );

  function updateFilter(changes) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (!value || value === 'all') next.delete(key);
      else next.set(key, String(value));
    }
    setParams(next);
  }

  async function markOne(id) {
    setBusyId(id);
    setFeedback({ error: '', message: '' });
    try {
      await budgetApi.markAlertRead(id);
      window.dispatchEvent(new Event('cloudledger:alerts-updated'));
      query.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to mark alert as read.',
        message: '',
      });
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setMarkingAll(true);
    setFeedback({ error: '', message: '' });
    try {
      const result = await budgetApi.markAllAlertsRead();
      setFeedback({
        error: '',
        message: `Marked ${result.markedCount} alert${result.markedCount === 1 ? '' : 's'} as read.`,
      });
      window.dispatchEvent(new Event('cloudledger:alerts-updated'));
      query.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to mark alerts as read.',
        message: '',
      });
    } finally {
      setMarkingAll(false);
    }
  }

  const data = query.data;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Alert center</p>
          <h1 className="room-title flex items-center gap-3">
            Budget alerts
            {data?.unreadCount > 0 && (
              <span className="analytics-badge">{data.unreadCount} unread</span>
            )}
          </h1>
          <p className="mt-2 text-xs text-muted">
            Persistent threshold events (in-app notifications; shared-workspace
            read state). No external email or Slack delivery is claimed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="room-secondary" onClick={query.reload}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            className="room-button"
            disabled={markingAll || !data?.unreadCount}
            onClick={markAll}
          >
            <CheckCheck size={14} /> Mark all as read
          </button>
        </div>
      </header>

      <Feedback error={feedback.error} message={feedback.message} />

      <div className="room-panel flex flex-wrap items-end gap-3 p-4">
        <label className="analytics-field">
          Notification state
          <select
            aria-label="Notification state"
            className="room-input"
            value={readState}
            onChange={(e) =>
              updateFilter({ readState: e.target.value, page: 1 })
            }
          >
            <option value="all">All alerts</option>
            <option value="unread">Unread only</option>
            <option value="read">Read only</option>
          </select>
        </label>
        {params.get('budgetId') && (
          <button
            className="room-secondary"
            onClick={() => updateFilter({ budgetId: null, page: 1 })}
          >
            Clear budget filter
          </button>
        )}
      </div>

      {query.loading && (
        <p role="status" className="room-panel p-8 text-sm text-muted">
          Loading alerts…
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
          <Bell size={24} className="mx-auto text-muted" />
          <h2 className="mt-3 text-base font-semibold">No alerts to show</h2>
          <p className="mt-2 text-sm text-muted">
            {readState === 'unread'
              ? 'All budget threshold notifications have been reviewed.'
              : 'Threshold notifications appear automatically when observed spend reaches a configured budget threshold.'}
          </p>
        </div>
      )}

      {data && data.items.length > 0 && (
        <>
          <ul className="space-y-3" aria-label="Budget alert list">
            {data.items.map((alert) => (
              <li
                key={alert.id}
                className={`room-panel p-5 ${alert.isRead ? 'opacity-80' : 'border-l-4 border-l-accent'}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/budgets/${alert.budgetId}`}
                        className="font-semibold text-accent hover:underline"
                      >
                        {alert.budgetName}
                      </Link>
                      <span className="rounded border border-line bg-canvas px-2 py-0.5 font-mono text-[10px] font-semibold">
                        {formatBps(alert.thresholdBasisPoints)} threshold
                      </span>
                      <span className="font-mono text-[11px] text-muted">
                        {alert.periodKey} UTC
                      </span>
                      <BudgetStatusBadge status={alert.statusAtTrigger} />
                      {!alert.isRead && (
                        <span className="analytics-badge">Unread</span>
                      )}
                    </div>
                    <p className="mt-2 text-sm leading-6">{alert.message}</p>
                    <p className="mt-1 font-mono text-[11px] text-muted">
                      Triggered at {money(alert.observedAmountMinor)} /{' '}
                      {money(alert.limitAmountMinor)} (
                      {formatUtilization(alert.utilizationBps)}) ·{' '}
                      {new Date(alert.createdAt).toISOString()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Link
                      to={`/budgets/${alert.budgetId}`}
                      className="room-secondary"
                    >
                      View budget
                    </Link>
                    {!alert.isRead && (
                      <button
                        className="room-button"
                        disabled={busyId === alert.id}
                        onClick={() => markOne(alert.id)}
                      >
                        <Check size={14} /> Mark as read
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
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
