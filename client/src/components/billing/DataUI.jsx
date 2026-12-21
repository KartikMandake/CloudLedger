import { LoaderCircle } from 'lucide-react';

export function ProviderBadge({ provider }) {
  const colors = {
    AWS: 'border-amber-200 bg-amber-50 text-amber-800',
    AZURE: 'border-blue-200 bg-blue-50 text-blue-800',
    GCP: 'border-slate-200 bg-white text-slate-800',
  };
  return (
    <span
      className={`inline-flex min-w-12 justify-center rounded border px-2 py-1 text-[11px] font-semibold ${colors[provider] || colors.GCP}`}
    >
      {provider === 'GCP' ? (
        <>
          <span className="text-blue-600">G</span>
          <span className="text-red-600">C</span>
          <span className="text-emerald-700">P</span>
        </>
      ) : provider === 'AZURE' ? (
        'Azure'
      ) : (
        provider
      )}
    </span>
  );
}
export function StatusBadge({ status }) {
  const style = ['FAILED', 'ERROR', 'CONFLICT', 'INVALID'].includes(status)
    ? 'bg-red-50 text-red-800'
    : ['RUNNING', 'SYNCING'].includes(status)
      ? 'bg-blue-50 text-blue-800'
      : status === 'ARCHIVED'
        ? 'bg-slate-100 text-slate-600'
        : 'bg-emerald-50 text-emerald-800';
  return (
    <span
      className={`inline-flex rounded px-2 py-1 text-[10px] font-semibold uppercase tracking-wide ${style}`}
    >
      {status}
    </span>
  );
}
export function Feedback({ error, message }) {
  if (!error && !message) return null;
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={`rounded-md border px-4 py-3 text-sm leading-6 ${error ? 'border-red-200 bg-red-50 text-red-800' : 'border-emerald-200 bg-emerald-50 text-emerald-900'}`}
    >
      {error || message}
    </p>
  );
}
export function QueryState({ query, empty, children }) {
  if (query.loading)
    return (
      <p
        role="status"
        className="flex items-center gap-2 py-10 text-sm text-muted"
      >
        <LoaderCircle className="animate-spin" size={16} /> Loading billing
        data…
      </p>
    );
  if (query.error)
    return (
      <div className="space-y-3">
        <Feedback error={query.error} />
        <button className="room-secondary" onClick={query.reload}>
          Try again
        </button>
      </div>
    );
  if (!query.data?.items.length)
    return (
      <div className="room-panel px-6 py-12 text-center text-sm leading-7 text-muted">
        {empty || 'No matching records.'}
      </div>
    );
  return children;
}
export function Pagination({ data, page, onChange }) {
  if (!data) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-4 text-xs text-muted">
      <span>
        {data.total.toLocaleString()} results · Page {page} of{' '}
        {Math.max(1, data.pages)}
      </span>
      <div className="flex gap-2">
        <button
          className="room-secondary"
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          Previous
        </button>
        <button
          className="room-secondary"
          disabled={page >= data.pages}
          onClick={() => onChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
export function FilterSelect({ label, value, onChange, options }) {
  return (
    <label className="flex min-w-0 items-center gap-2 text-xs text-muted">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="room-input min-w-0"
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
