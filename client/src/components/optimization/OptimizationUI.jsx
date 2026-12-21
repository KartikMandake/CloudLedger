export function PriorityBadge({ priority = 'LOW' }) {
  const classes = {
    HIGH: 'bg-red-50 text-red-800 border-red-200',
    MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
    LOW: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${classes[priority] || classes.LOW}`}
    >
      {priority}
    </span>
  );
}

export function RecStatusBadge({ status = 'OPEN' }) {
  const classes = {
    OPEN: 'bg-rose-50 text-rose-800 border-rose-200',
    ACCEPTED: 'bg-blue-50 text-blue-800 border-blue-200',
    APPLIED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    DISMISSED: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${classes[status] || classes.OPEN}`}
    >
      {status}
    </span>
  );
}
