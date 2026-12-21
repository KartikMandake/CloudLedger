import { Activity } from 'lucide-react';
import { useHealth } from '../hooks/useHealth.js';

export default function HealthStatus() {
  const { loading, data, error } = useHealth();
  return (
    <section
      aria-labelledby="connection-title"
      className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <Activity size={20} className="text-teal-700" />
        <h2 id="connection-title" className="font-semibold">
          Platform connection
        </h2>
      </div>
      <div role="status" aria-live="polite" className="mt-5 text-sm">
        {loading && <p className="text-slate-500">Checking API connection…</p>}
        {error && <p className="text-red-700">{error}</p>}
        {data && (
          <>
            <p className="font-medium text-teal-700">API connected</p>
            <dl className="mt-4 grid gap-4 text-slate-600 sm:grid-cols-2">
              <div>
                <dt className="text-xs text-slate-400">Service</dt>
                <dd className="mt-1">{data.service}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-400">Database</dt>
                <dd className="mt-1 capitalize">{data.database}</dd>
              </div>
            </dl>
          </>
        )}
      </div>
    </section>
  );
}
