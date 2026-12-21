import {
  ANOMALY_SEVERITY_LABELS,
  ANOMALY_STATUS_LABELS,
  OUTCOME_LABELS,
} from '../../utils/anomalies.js';

export function SeverityBadge({ severity = 'LOW' }) {
  const classes = {
    LOW: 'bg-slate-100 text-slate-700 border-slate-200',
    MEDIUM: 'bg-amber-50 text-amber-800 border-amber-200',
    HIGH: 'bg-orange-50 text-orange-800 border-orange-200',
    CRITICAL: 'bg-red-50 text-red-800 border-red-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${classes[severity] || classes.LOW}`}
    >
      {ANOMALY_SEVERITY_LABELS[severity] || severity}
    </span>
  );
}

export function AnomalyStatusBadge({ status = 'OPEN' }) {
  const classes = {
    OPEN: 'bg-rose-50 text-rose-800 border-rose-200',
    ACKNOWLEDGED: 'bg-blue-50 text-blue-800 border-blue-200',
    RESOLVED: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    DISMISSED: 'bg-slate-100 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${classes[status] || classes.OPEN}`}
    >
      {ANOMALY_STATUS_LABELS[status] || status}
    </span>
  );
}

export function OutcomeBadge({ outcome = 'ANOMALY' }) {
  const classes = {
    ANOMALY: 'bg-amber-50 text-amber-800 border-amber-200',
    NORMAL: 'bg-slate-100 text-slate-700 border-slate-200',
    INSUFFICIENT_HISTORY: 'bg-blue-50 text-blue-800 border-blue-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-medium ${classes[outcome] || classes.ANOMALY}`}
    >
      {OUTCOME_LABELS[outcome] || outcome}
    </span>
  );
}
