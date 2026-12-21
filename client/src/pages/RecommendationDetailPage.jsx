import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { optimizationApi } from '../services/optimization.js';
import { money } from '../utils/analytics.js';
import { CATEGORY_LABELS } from '../utils/optimization.js';
import {
  PriorityBadge,
  RecStatusBadge,
} from '../components/optimization/OptimizationUI.jsx';
import { Feedback, ProviderBadge } from '../components/billing/DataUI.jsx';

export default function RecommendationDetailPage() {
  const { id } = useParams();
  const query = useApiQuery(`/recommendations/${id}`);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  async function transition(status) {
    setBusy(true);
    setFeedback({ error: '', message: '' });
    try {
      await optimizationApi.updateStatus(id, {
        status,
        note: note.trim() || undefined,
      });
      setFeedback({
        error: '',
        message:
          status === 'APPLIED'
            ? 'Marked as APPLIED (user-reported tracking only; realized savings are not verified).'
            : `Recommendation marked as ${status}.`,
      });
      setNote('');
      query.reload();
    } catch (error) {
      setFeedback({ error: error.message || 'Update failed.', message: '' });
    } finally {
      setBusy(false);
    }
  }

  if (query.loading) {
    return (
      <p role="status" className="room-panel p-8 text-sm text-muted">
        Loading recommendation…
      </p>
    );
  }
  if (query.error) {
    return (
      <div className="space-y-3">
        <Feedback error={query.error} />
        <Link to="/recommendations" className="room-text-button">
          <ArrowLeft size={14} /> Back to recommendations
        </Link>
      </div>
    );
  }

  const r = query.data.recommendation;
  const resource = query.data.resource;
  const chartData = (query.data.utilization || []).map((u) => ({
    date: u.date,
    avgCpu:
      u.averageCpuUtilizationBps == null
        ? null
        : u.averageCpuUtilizationBps / 100,
    peakCpu:
      u.peakCpuUtilizationBps == null ? null : u.peakCpuUtilizationBps / 100,
    avgMem:
      u.averageMemoryUtilizationBps == null
        ? null
        : u.averageMemoryUtilizationBps / 100,
  }));

  return (
    <div className="space-y-6">
      <Link to="/recommendations" className="room-text-button">
        <ArrowLeft size={14} /> Back to recommendations
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">
            FinOps Control Room / Recommendation detail
          </p>
          <h1 className="room-title flex flex-wrap items-center gap-3">
            <ProviderBadge provider={r.provider} />
            <span>{r.title}</span>
          </h1>
          <p className="mt-2 text-xs text-muted">
            {CATEGORY_LABELS[r.category]} · {r.ruleId} ({r.ruleVersion}) · Data
            quality: {r.dataQuality} · Estimate source: {r.estimateSource}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <PriorityBadge priority={r.priority} />
          <RecStatusBadge status={r.status} />
        </div>
      </header>

      <Feedback error={feedback.error} message={feedback.message} />

      <section className="room-panel grid sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-b border-line p-5 sm:border-r lg:border-b-0">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Conditional est. savings
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold">
            {r.estimatedMonthlySavingsMinor == null
              ? 'Review only'
              : `${money(r.estimatedMonthlySavingsMinor)}/mo`}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {r.includedInSavingsTotal
              ? 'Included in non-overlapping total'
              : 'Excluded (alternative or review-only)'}
          </p>
        </div>
        <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Current → proposed
          </p>
          <p className="mt-2 font-mono text-xs font-semibold">
            {r.evidence?.currentConfiguration || '—'}
          </p>
          <p className="mt-1 font-mono text-xs text-muted">
            → {r.evidence?.recommendedConfiguration || '—'}
          </p>
        </div>
        <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Monthly cost comparison
          </p>
          <p className="mt-2 font-mono text-sm">
            {r.evidence?.currentMonthlyCostMinor == null
              ? '—'
              : money(r.evidence.currentMonthlyCostMinor)}{' '}
            →{' '}
            {r.evidence?.recommendedMonthlyCostMinor == null
              ? '—'
              : money(r.evidence.recommendedMonthlyCostMinor)}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {r.estimateSource} (not live provider pricing)
          </p>
        </div>
        <div className="p-5">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Latest evaluation
          </p>
          <p className="mt-2 text-sm font-semibold">{r.latestOutcome}</p>
          <p className="mt-1 font-mono text-[10px] text-muted">
            {new Date(r.lastEvaluatedAt).toISOString()}
          </p>
        </div>
      </section>

      {resource?.resourceType === 'COMPUTE_INSTANCE' &&
        chartData.length > 0 && (
          <section className="room-panel">
            <div className="room-panel-heading">
              <h2>Supporting utilization telemetry (UTC)</h2>
              <span className="text-[10px] text-muted">
                Missing observations stay gaps
              </span>
            </div>
            <div className="p-4">
              <div className="analytics-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
                    <CartesianGrid stroke="#dfe6e1" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tickFormatter={(v) => v.slice(5)}
                      tick={{ fontSize: 10 }}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tickFormatter={(v) => `${v}%`}
                      tick={{ fontSize: 10 }}
                    />
                    <Tooltip formatter={(v) => `${v}%`} />
                    <Legend />
                    <Line
                      name="Avg CPU %"
                      dataKey="avgCpu"
                      stroke="#087f70"
                      strokeWidth={2}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                    <Line
                      name="Peak CPU %"
                      dataKey="peakCpu"
                      stroke="#b85c4b"
                      strokeWidth={1.5}
                      strokeDasharray="4 4"
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                    <Line
                      name="Avg Memory %"
                      dataKey="avgMem"
                      stroke="#537faf"
                      strokeWidth={2}
                      connectNulls={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        )}

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="room-panel space-y-4 p-5 text-xs leading-6">
          <div>
            <h2 className="text-sm font-semibold">Evidence &amp; rationale</h2>
            <p className="mt-1">{r.evidence?.summary}</p>
            <p className="mt-2 font-medium">
              Suggested action: {r.evidence?.suggestedAction}
            </p>
          </div>
          <div>
            <h3 className="font-semibold uppercase tracking-wide text-muted">
              Preconditions
            </h3>
            <ul className="mt-1 space-y-1 text-muted">
              {(r.evidence?.preconditions || []).map((p) => (
                <li key={p}>• {p}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold uppercase tracking-wide text-muted">
              Risks &amp; limitations
            </h3>
            <ul className="mt-1 space-y-1 text-muted">
              {[
                ...(r.evidence?.risks || []),
                ...(r.evidence?.limitations || []),
              ].map((item) => (
                <li key={item}>• {item}</li>
              ))}
            </ul>
          </div>
        </section>

        <section className="room-panel p-5">
          <h2 className="text-sm font-semibold">Lifecycle tracking</h2>
          <p className="mt-1 text-xs text-muted">
            APPLIED is user-reported tracking only. CloudLedger does not execute
            cloud provider mutations.
          </p>
          {r.recurredAfterApplied && (
            <p className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              Note: new evidence indicates this opportunity recurred after being
              marked APPLIED.
            </p>
          )}
          <label className="analytics-field mt-4">
            Note (optional)
            <textarea
              aria-label="Recommendation note"
              className="room-input min-h-20"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="room-secondary"
              disabled={busy || r.status === 'ACCEPTED'}
              onClick={() => transition('ACCEPTED')}
            >
              Accept
            </button>
            <button
              className="room-button"
              disabled={busy || r.status === 'APPLIED'}
              onClick={() => transition('APPLIED')}
            >
              Mark as applied
            </button>
            <button
              className="room-secondary"
              disabled={busy || r.status === 'DISMISSED'}
              onClick={() => transition('DISMISSED')}
            >
              Dismiss
            </button>
            {r.status !== 'OPEN' && (
              <button
                className="room-text-button"
                disabled={busy}
                onClick={() => transition('OPEN')}
              >
                Reopen
              </button>
            )}
          </div>
          {r.resolutionNote && (
            <div className="mt-4 rounded border border-line bg-canvas p-3 text-xs">
              <p className="font-semibold">Latest note</p>
              <p className="mt-1 text-muted">{r.resolutionNote}</p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
