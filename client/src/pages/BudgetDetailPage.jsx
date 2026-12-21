import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Archive,
  RefreshCw,
  ExternalLink,
  Pencil,
} from 'lucide-react';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { budgetApi } from '../services/budgets.js';
import { money } from '../utils/analytics.js';
import {
  formatBps,
  formatUtilization,
  scopeToExplorerSearch,
} from '../utils/budgets.js';
import {
  BudgetProgressBar,
  BudgetStatusBadge,
  ForecastRiskBadge,
} from '../components/budgets/BudgetUI.jsx';
import { Feedback, Pagination } from '../components/billing/DataUI.jsx';
import ConfirmDialog from '../components/billing/ConfirmDialog.jsx';

export default function BudgetDetailPage() {
  const { id } = useParams();
  const [historyPage, setHistoryPage] = useState(1);
  const [feedback, setFeedback] = useState({ error: '', message: '' });
  const [evaluating, setEvaluating] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [archiving, setArchiving] = useState(false);

  const detailQuery = useApiQuery(`/budgets/${id}`);
  const historyQuery = useApiQuery(
    `/budgets/${id}/history?page=${historyPage}&limit=12`,
  );

  async function evaluateNow() {
    setEvaluating(true);
    setFeedback({ error: '', message: '' });
    try {
      const result = await budgetApi.evaluate(id);
      setFeedback({
        error: '',
        message: `Evaluated for ${result.periodKey} UTC. ${result.alertsCreated} new alert${result.alertsCreated === 1 ? '' : 's'} created.`,
      });
      detailQuery.reload();
      historyQuery.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Evaluation failed.',
        message: '',
      });
    } finally {
      setEvaluating(false);
    }
  }

  async function confirmArchive() {
    setArchiving(true);
    setFeedback({ error: '', message: '' });
    try {
      await budgetApi.archive(id);
      setArchiveOpen(false);
      setFeedback({
        error: '',
        message:
          'Budget archived. Historical monthly periods and alerts are retained.',
      });
      detailQuery.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to archive budget.',
        message: '',
      });
    } finally {
      setArchiving(false);
    }
  }

  if (detailQuery.loading) {
    return (
      <p role="status" className="room-panel p-8 text-sm text-muted">
        Loading budget details…
      </p>
    );
  }
  if (detailQuery.error) {
    return (
      <div className="space-y-3">
        <Feedback error={detailQuery.error} />
        <Link to="/budgets" className="room-text-button">
          <ArrowLeft size={14} /> Back to budgets
        </Link>
      </div>
    );
  }

  const budget = detailQuery.data?.budget;
  const recentAlerts = detailQuery.data?.recentAlerts || [];
  const p = budget?.currentPeriod;
  const explorerUrl = `/analytics?${scopeToExplorerSearch(budget.scope)}`;

  return (
    <div className="space-y-6">
      <Link to="/budgets" className="room-text-button">
        <ArrowLeft size={14} /> Back to budgets
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="room-eyebrow">FinOps Control Room / Budget detail</p>
          <h1 className="room-title flex flex-wrap items-center gap-3">
            <span>{budget.name}</span>
            {budget.archivedAt && (
              <span className="rounded bg-slate-200 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-700">
                Archived
              </span>
            )}
          </h1>
          <p className="mt-2 text-xs text-muted">{budget.scopeLabel}</p>
          {budget.description && (
            <p className="mt-1 text-sm text-muted">{budget.description}</p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to={explorerUrl} className="room-secondary">
            <ExternalLink size={14} /> Open in Cost Explorer
          </Link>
          {!budget.archivedAt && (
            <>
              <button
                className="room-secondary"
                onClick={evaluateNow}
                disabled={evaluating}
              >
                <RefreshCw size={14} />
                {evaluating ? 'Evaluating…' : 'Evaluate now'}
              </button>
              <Link to={`/budgets/${budget.id}/edit`} className="room-button">
                <Pencil size={14} /> Edit
              </Link>
              <button
                className="room-secondary text-red-700"
                onClick={() => setArchiveOpen(true)}
              >
                <Archive size={14} /> Archive
              </button>
            </>
          )}
        </div>
      </header>

      <Feedback error={feedback.error} message={feedback.message} />

      <section
        className="room-panel overflow-hidden"
        aria-label="Current period metrics"
      >
        <div className="grid sm:grid-cols-2 lg:grid-cols-4">
          <div className="border-b border-line p-5 sm:border-r lg:border-b-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Observed MTD spend
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
              {p?.observedAmountMinor == null
                ? 'No data'
                : money(p.observedAmountMinor)}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              of {money(budget.amountMinor)} monthly limit
            </p>
          </div>
          <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Remaining / overspent
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
              {p?.overspentAmountMinor > 0
                ? `−${money(p.overspentAmountMinor)}`
                : p?.remainingAmountMinor == null
                  ? '—'
                  : money(p.remainingAmountMinor)}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {p?.overspentAmountMinor > 0 ? 'Over limit' : 'Remaining'} ·{' '}
              {formatUtilization(p?.utilizationBps)}
            </p>
          </div>
          <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Status &amp; days left
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <BudgetStatusBadge status={p?.status || 'NO_DATA'} />
            </div>
            <p className="mt-2 text-[11px] text-muted">
              {p?.daysRemaining ?? '—'} UTC days remaining in{' '}
              {p?.periodKey || budget.startMonth}
            </p>
          </div>
          <div className="p-5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
              Forecast (separate risk)
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
              {p?.forecastAvailable
                ? money(p.forecastAmountMinor)
                : 'Unavailable'}
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <ForecastRiskBadge risk={p?.forecastRisk || 'UNAVAILABLE'} />
              {p?.forecastAvailable && p.forecastVarianceMinor != null && (
                <span className="font-mono text-[11px] text-muted">
                  ({p.forecastVarianceMinor >= 0 ? '+' : ''}
                  {money(p.forecastVarianceMinor)})
                </span>
              )}
            </div>
          </div>
        </div>
        <div className="border-t border-line p-5">
          <BudgetProgressBar
            utilizationBps={p?.utilizationBps}
            thresholdsBps={p?.thresholdsBps || budget.thresholdsBps}
            status={p?.status || 'NO_DATA'}
            label="Current period budget utilization"
          />
          <p className="mt-3 text-[11px] text-muted">
            {p?.availableBillingDays ?? 0} observed billing day
            {p?.availableBillingDays === 1 ? '' : 's'} ·{' '}
            {p?.missingBillingDays ?? 0} missing ·{' '}
            {p?.incompleteAccountDays ?? 0} incomplete account day
            {p?.incompleteAccountDays === 1 ? '' : 's'} · Avg observed daily:{' '}
            <span className="font-mono">
              {money(p?.averageObservedDailyAmountMinor)}
            </span>
          </p>
          {p?.evaluatedAt && (
            <p className="mt-1 text-[11px] text-muted">
              Last evaluated {new Date(p.evaluatedAt).toISOString()} ·{' '}
              {p.coverageCaveat}
            </p>
          )}
          {p?.evaluationError && (
            <p role="alert" className="mt-2 text-xs text-red-700">
              Last evaluation reported error: {p.evaluationError}. Click
              Evaluate now to retry.
            </p>
          )}
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="room-panel">
          <div className="room-panel-heading">
            <h2>Historical monthly periods</h2>
            <span className="font-mono text-[10px] uppercase text-muted">
              Snapshot preserved
            </span>
          </div>
          <div className="overflow-x-auto p-4">
            {historyQuery.loading ? (
              <p className="text-xs text-muted">Loading history…</p>
            ) : !historyQuery.data?.items.length ? (
              <p className="text-xs text-muted">
                No evaluated periods recorded yet.
              </p>
            ) : (
              <>
                <table className="room-table">
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th>Limit</th>
                      <th>Observed</th>
                      <th>Status</th>
                      <th>Thresholds</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historyQuery.data.items.map((period) => (
                      <tr key={period.id}>
                        <td className="font-mono whitespace-nowrap">
                          {period.periodKey}
                          {period.closedAt && (
                            <span className="ml-1.5 text-[10px] text-muted">
                              (closed)
                            </span>
                          )}
                        </td>
                        <td className="font-mono">
                          {money(period.amountMinor)}
                        </td>
                        <td className="font-mono">
                          {period.observedAmountMinor == null
                            ? 'No data'
                            : money(period.observedAmountMinor)}
                        </td>
                        <td>
                          <BudgetStatusBadge status={period.status} />
                        </td>
                        <td className="font-mono text-[11px] text-muted">
                          {period.thresholdsBps.map(formatBps).join(', ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <Pagination
                  data={historyQuery.data.pagination}
                  page={historyPage}
                  onChange={setHistoryPage}
                />
              </>
            )}
          </div>
        </section>

        <section className="room-panel">
          <div className="room-panel-heading">
            <h2>Recent alerts</h2>
            <Link
              to={`/alerts?budgetId=${budget.id}`}
              className="room-text-button"
            >
              View all
            </Link>
          </div>
          <div className="p-4">
            {!recentAlerts.length ? (
              <p className="text-xs text-muted">
                No threshold alerts generated for this budget yet.
              </p>
            ) : (
              <ul className="divide-y divide-line">
                {recentAlerts.map((alert) => (
                  <li key={alert.id} className="py-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold">
                        {formatBps(alert.thresholdBasisPoints)} ·{' '}
                        {alert.periodKey}
                      </span>
                      <span className="text-[10px] uppercase text-muted">
                        {alert.isRead ? 'Read' : 'Unread'}
                      </span>
                    </div>
                    <p className="mt-1 leading-5 text-muted">{alert.message}</p>
                    <p className="mt-1 font-mono text-[10px] text-muted">
                      {new Date(alert.createdAt).toISOString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>

      <ConfirmDialog
        open={archiveOpen}
        title="Archive budget?"
        onClose={() => setArchiveOpen(false)}
        onConfirm={confirmArchive}
        pending={archiving}
        confirmText="Archive budget"
      >
        Archiving <strong>{budget.name}</strong> stops future monthly
        evaluations and alerts while retaining every historical period and alert
        record.
      </ConfirmDialog>
    </div>
  );
}
