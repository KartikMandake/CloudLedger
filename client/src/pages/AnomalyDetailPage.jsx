import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
  Legend,
} from 'recharts';
import { useApiQuery } from '../hooks/useApiQuery.js';
import { anomalyApi } from '../services/anomalies.js';
import { money } from '../utils/analytics.js';
import { anomalyExplorerUrl, formatRelativePct } from '../utils/anomalies.js';
import {
  AnomalyStatusBadge,
  OutcomeBadge,
  SeverityBadge,
} from '../components/anomalies/AnomalyUI.jsx';
import { Feedback, ProviderBadge } from '../components/billing/DataUI.jsx';

const axisMoney = (v) => `$${Math.round(v / 100).toLocaleString('en-US')}`;

function ContributionTable({ title, rows = [] }) {
  if (!rows.length) return null;
  return (
    <div className="room-panel">
      <div className="room-panel-heading">
        <h3>{title}</h3>
        <span className="text-[10px] uppercase opacity-60">Observed only</span>
      </div>
      <div className="overflow-x-auto p-3">
        <table className="room-table">
          <thead>
            <tr>
              <th>{title}</th>
              <th>Day spend</th>
              <th>Hist avg</th>
              <th>Delta</th>
              <th>Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key}>
                <td>{row.key}</td>
                <td className="font-mono">{money(row.amountMinor)}</td>
                <td className="font-mono">
                  {row.baselineAmountMinor == null
                    ? '—'
                    : money(row.baselineAmountMinor)}
                </td>
                <td className="font-mono">
                  {row.deltaMinor == null ? '—' : money(row.deltaMinor)}
                </td>
                <td className="font-mono">
                  {row.shareBps == null
                    ? '—'
                    : `${(row.shareBps / 100).toFixed(2)}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function AnomalyDetailPage() {
  const { id } = useParams();
  const query = useApiQuery(`/anomalies/${id}`);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ error: '', message: '' });

  async function transition(nextStatus) {
    setBusy(true);
    setFeedback({ error: '', message: '' });
    try {
      await anomalyApi.updateStatus(id, {
        status: nextStatus,
        note: note.trim() || undefined,
      });
      setFeedback({
        error: '',
        message: `Anomaly marked as ${nextStatus}.`,
      });
      setNote('');
      query.reload();
    } catch (error) {
      setFeedback({
        error: error.message || 'Unable to update status.',
        message: '',
      });
    } finally {
      setBusy(false);
    }
  }

  if (query.loading) {
    return (
      <p role="status" className="room-panel p-8 text-sm text-muted">
        Loading anomaly evidence…
      </p>
    );
  }
  if (query.error) {
    return (
      <div className="space-y-3">
        <Feedback error={query.error} />
        <Link to="/anomalies" className="room-text-button">
          <ArrowLeft size={14} /> Back to anomalies
        </Link>
      </div>
    );
  }

  const a = query.data.anomaly;
  const chartData = (a.evidence?.series || []).map((pt) => ({
    date: pt.date,
    actual: pt.observed ? pt.amountMinor : null,
    baseline: a.expectedAmountMinor,
  }));

  return (
    <div className="space-y-6">
      <Link to="/anomalies" className="room-text-button">
        <ArrowLeft size={14} /> Back to anomalies
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="room-eyebrow">
            FinOps Control Room / Anomaly investigation
          </p>
          <h1 className="room-title flex flex-wrap items-center gap-3">
            <ProviderBadge provider={a.provider} />
            <span>
              {a.service} · {a.date}
            </span>
          </h1>
          <p className="mt-2 text-xs text-muted">
            {a.accountName} · {a.methodologyVersion} ·{' '}
            {a.historicalObservationCount} historical observations (
            {a.evidence?.lookbackFrom} – {a.evidence?.lookbackTo})
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={anomalyExplorerUrl(a)} className="room-secondary">
            <ExternalLink size={14} /> Open in Cost Explorer
          </Link>
        </div>
      </header>

      <Feedback error={feedback.error} message={feedback.message} />

      <section
        aria-label="Anomaly metrics"
        className="room-panel grid sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="border-b border-line p-5 sm:border-r lg:border-b-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Actual day spend
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {money(a.actualAmountMinor)}
          </p>
          <p className="mt-1 text-[11px] text-muted">{a.date} UTC</p>
        </div>
        <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Expected median baseline
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {a.expectedDisplay}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            MAD: {money(Math.round(a.medianAbsoluteDeviation))}
          </p>
        </div>
        <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Statistical excess
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">
            {a.excessDisplay}
          </p>
          <p className="mt-1 font-mono text-[11px] text-muted">
            {formatRelativePct(a.relativeIncreaseBps)}
          </p>
        </div>
        <div className="p-5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">
            Severity &amp; lifecycle
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            <SeverityBadge severity={a.severity} />
            <AnomalyStatusBadge status={a.status} />
            <OutcomeBadge outcome={a.latestOutcome} />
          </div>
          <p className="mt-2 text-[11px] text-muted">{a.severityReason}</p>
        </div>
      </section>

      <section className="room-panel">
        <div className="room-panel-heading">
          <h2>Actual daily spend vs historical median baseline (UTC)</h2>
          <span className="font-mono text-[10px] text-muted">
            {a.zeroMadFallback
              ? 'Zero-variance fallback'
              : `Modified z-score: ${a.statisticalScore}`}
          </span>
        </div>
        <div className="p-4">
          <div
            className="analytics-chart"
            role="img"
            aria-label="Daily actual expenditure compared with rolling median baseline; missing dates are gaps"
          >
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={chartData}
                margin={{ top: 12, right: 16, bottom: 8, left: 10 }}
              >
                <CartesianGrid stroke="#dfe6e1" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(v) => v.slice(5)}
                  minTickGap={30}
                  tick={{ fontSize: 10 }}
                />
                <YAxis
                  tickFormatter={axisMoney}
                  width={72}
                  tick={{ fontSize: 10 }}
                />
                <Tooltip formatter={(value) => money(value)} />
                <Legend />
                <ReferenceLine
                  y={a.expectedAmountMinor}
                  stroke="#526d78"
                  strokeDasharray="6 4"
                  label={{
                    value: 'Median',
                    position: 'insideTopRight',
                    fontSize: 10,
                  }}
                />
                <ReferenceLine
                  x={a.date}
                  stroke="#b85c4b"
                  strokeDasharray="4 4"
                />
                <Line
                  name="Observed daily spend"
                  dataKey="actual"
                  stroke="#087f70"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                  connectNulls={false}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-2 text-[11px] text-muted">
            Missing historical dates remain gaps (never zero-filled). Dashed
            vertical line marks the evaluated anomaly date ({a.date} UTC).
          </p>
        </div>
      </section>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section className="room-panel p-5">
          <h2 className="text-sm font-semibold">Evidence &amp; explanation</h2>
          <p className="mt-2 text-sm leading-6">{a.evidence?.explanation}</p>
          <p className="mt-3 text-[11px] text-muted">
            {a.evidence?.coverageCaveat}
          </p>
          <h3 className="mt-5 text-xs font-semibold uppercase tracking-wide text-muted">
            Investigation suggestions
          </h3>
          <ul className="mt-2 space-y-1.5 text-xs leading-5 text-muted">
            {(a.evidence?.suggestions || []).map((s) => (
              <li key={s}>• {s}</li>
            ))}
          </ul>
          <p className="mt-4 font-mono text-[10px] text-muted">
            Detected {new Date(a.detectedAt).toISOString()} · Last evaluated{' '}
            {new Date(a.lastEvaluatedAt).toISOString()}
          </p>
        </section>

        <section className="room-panel p-5">
          <h2 className="text-sm font-semibold">
            Review &amp; lifecycle status
          </h2>
          <p className="mt-1 text-xs text-muted">
            Resolved indicates investigation completion — CloudLedger does not
            modify cloud infrastructure automatically.
          </p>
          <label className="analytics-field mt-4">
            Investigation note (optional)
            <textarea
              aria-label="Investigation note"
              className="room-input min-h-20"
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Document findings or confirmation"
            />
          </label>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              className="room-secondary"
              disabled={busy || a.status === 'ACKNOWLEDGED'}
              onClick={() => transition('ACKNOWLEDGED')}
            >
              Acknowledge
            </button>
            <button
              className="room-button"
              disabled={busy || a.status === 'RESOLVED'}
              onClick={() => transition('RESOLVED')}
            >
              Resolve
            </button>
            <button
              className="room-secondary"
              disabled={busy || a.status === 'DISMISSED'}
              onClick={() => transition('DISMISSED')}
            >
              Dismiss
            </button>
            {a.status !== 'OPEN' && (
              <button
                className="room-text-button"
                disabled={busy}
                onClick={() => transition('OPEN')}
              >
                Reopen
              </button>
            )}
          </div>
          {a.resolutionNote && (
            <div className="mt-4 rounded border border-line bg-canvas p-3 text-xs">
              <p className="font-semibold">Latest note</p>
              <p className="mt-1 text-muted">{a.resolutionNote}</p>
            </div>
          )}
        </section>
      </div>

      <section aria-label="Contribution analysis" className="space-y-4">
        <p className="text-xs text-muted">
          Contribution tables show observed dimensional shares on {a.date} UTC
          versus their prior lookback average — these are observed associations,
          not confirmed operational root causes.
        </p>
        <div className="grid gap-4 lg:grid-cols-2">
          <ContributionTable
            title="Region"
            rows={a.evidence?.contributions?.region}
          />
          <ContributionTable
            title="Project"
            rows={a.evidence?.contributions?.project}
          />
          <ContributionTable
            title="Team"
            rows={a.evidence?.contributions?.team}
          />
          <ContributionTable
            title="Environment"
            rows={a.evidence?.contributions?.environment}
          />
        </div>
      </section>
    </div>
  );
}
