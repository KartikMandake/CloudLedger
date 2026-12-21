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
import { money } from '../utils/analytics.js';
import { Feedback, ProviderBadge } from '../components/billing/DataUI.jsx';

export default function ResourceDetailPage() {
  const { id } = useParams();
  const detailQuery = useApiQuery(`/resources/${id}`);
  const utilQuery = useApiQuery(`/resources/${id}/utilization?days=30`);

  if (detailQuery.loading) {
    return (
      <p role="status" className="room-panel p-8 text-sm text-muted">
        Loading resource details…
      </p>
    );
  }
  if (detailQuery.error) {
    return (
      <div className="space-y-3">
        <Feedback error={detailQuery.error} />
        <Link to="/resources" className="room-text-button">
          <ArrowLeft size={14} /> Back to resources
        </Link>
      </div>
    );
  }

  const r = detailQuery.data.resource;
  const chartData = (utilQuery.data?.items || []).map((u) => ({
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
      <Link to="/resources" className="room-text-button">
        <ArrowLeft size={14} /> Back to resources
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="room-eyebrow">FinOps Control Room / Resource detail</p>
          <h1 className="room-title flex items-center gap-3">
            <ProviderBadge provider={r.provider} />
            <span>{r.resourceName}</span>
          </h1>
          <p className="mt-1 font-mono text-xs text-muted">
            {r.externalResourceId} · {r.service} · {r.region}
          </p>
        </div>
        <span className="analytics-badge">{r.dataSource}</span>
      </header>

      <section className="room-panel grid sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-b border-line p-5 sm:border-r lg:border-b-0">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Configuration
          </p>
          <p className="mt-2 font-mono text-sm font-semibold">
            {r.configuration?.instanceType ||
              (r.configuration?.sizeGiB
                ? `${r.configuration.sizeGiB} GiB ${r.configuration.volumeType || ''}`
                : '—')}
          </p>
          {r.configuration?.vcpu && (
            <p className="mt-1 text-xs text-muted">
              {r.configuration.vcpu} vCPU ·{' '}
              {Math.round((r.configuration.memoryMiB || 0) / 1024)} GiB RAM
            </p>
          )}
        </div>
        <div className="border-b border-line p-5 lg:border-b-0 lg:border-r">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Lifecycle / Attachment
          </p>
          <p className="mt-2 text-sm font-semibold">{r.lifecycleState}</p>
          <p className="mt-1 text-xs text-muted">{r.attachmentState}</p>
        </div>
        <div className="border-b border-line p-5 sm:border-r sm:border-b-0">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Monthly cost estimate
          </p>
          <p className="mt-2 font-mono text-lg font-semibold">
            {r.currentMonthlyCostMinor == null
              ? 'Unavailable'
              : money(r.currentMonthlyCostMinor)}
          </p>
          <p className="mt-1 text-[10px] text-muted">{r.costEstimateSource}</p>
        </div>
        <div className="p-5">
          <p className="text-[10px] font-semibold uppercase text-muted">
            Tags &amp; freshness
          </p>
          <p className="mt-2 text-xs">
            {[r.project, r.team, r.environment].filter(Boolean).join(' · ') ||
              'Unallocated'}
          </p>
          <p className="mt-1 font-mono text-[10px] text-muted">
            Observed {new Date(r.observedAt).toISOString().slice(0, 10)}
          </p>
        </div>
      </section>

      {r.resourceType === 'COMPUTE_INSTANCE' && (
        <section className="room-panel">
          <div className="room-panel-heading">
            <h2>Daily CPU &amp; memory utilization (UTC)</h2>
            <span className="text-[10px] text-muted">
              Missing metrics remain gaps
            </span>
          </div>
          <div className="p-4">
            {!chartData.length ? (
              <p className="text-xs text-muted">
                No utilization observations recorded yet.
              </p>
            ) : (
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
            )}
          </div>
        </section>
      )}
    </div>
  );
}
