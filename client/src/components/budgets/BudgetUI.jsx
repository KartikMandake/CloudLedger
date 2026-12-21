import {
  BUDGET_STATUS_LABELS,
  FORECAST_RISK_LABELS,
  formatBps,
  formatUtilization,
} from '../../utils/budgets.js';

export function BudgetStatusBadge({ status = 'NO_DATA' }) {
  const classes = {
    ON_TRACK: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    WARNING: 'bg-amber-50 text-amber-800 border-amber-200',
    REACHED: 'bg-orange-50 text-orange-800 border-orange-200',
    EXCEEDED: 'bg-red-50 text-red-800 border-red-200',
    NO_DATA: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${classes[status] || classes.NO_DATA}`}
    >
      {BUDGET_STATUS_LABELS[status] || status}
    </span>
  );
}

export function ForecastRiskBadge({ risk = 'UNAVAILABLE' }) {
  const classes = {
    ON_TRACK: 'bg-teal-50 text-teal-900 border-teal-200',
    PROJECTED_EXCEEDED: 'bg-rose-50 text-rose-800 border-rose-200',
    UNAVAILABLE: 'bg-slate-50 text-slate-600 border-slate-200',
  };
  return (
    <span
      className={`inline-flex rounded border px-2 py-0.5 text-[10px] font-medium ${classes[risk] || classes.UNAVAILABLE}`}
    >
      {FORECAST_RISK_LABELS[risk] || risk}
    </span>
  );
}

export function BudgetProgressBar({
  utilizationBps,
  thresholdsBps = [5000, 8000, 10000],
  status = 'NO_DATA',
  label = 'Budget utilization',
}) {
  const maxScale = Math.max(
    10000,
    ...thresholdsBps.filter((v) => v <= 20000),
    utilizationBps != null ? Math.min(utilizationBps, 20000) : 0,
  );
  const clampedFill =
    utilizationBps == null
      ? 0
      : Math.max(0, Math.min(100, (utilizationBps / maxScale) * 100));
  const fillColor =
    status === 'EXCEEDED' || status === 'REACHED'
      ? 'bg-red-600'
      : status === 'WARNING'
        ? 'bg-amber-500'
        : status === 'NO_DATA'
          ? 'bg-slate-300'
          : 'bg-accent';

  return (
    <div>
      <div
        className="relative h-3 w-full overflow-hidden rounded bg-slate-200/80"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={
          utilizationBps == null ? 0 : Math.round(utilizationBps / 100)
        }
        aria-valuetext={formatUtilization(utilizationBps)}
      >
        <div
          className={`h-full transition-all ${fillColor}`}
          style={{ width: `${clampedFill}%` }}
        />
        {thresholdsBps.map((threshold) => {
          const left = Math.min(100, (threshold / maxScale) * 100);
          return (
            <span
              key={threshold}
              title={`Threshold ${formatBps(threshold)}`}
              className="absolute top-0 h-full w-px bg-ink/70"
              style={{ left: `${left}%` }}
            />
          );
        })}
      </div>
      <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-[10px] opacity-65">
        {thresholdsBps.map((t) => (
          <span key={t} className="font-mono">
            {formatBps(t)}
          </span>
        ))}
      </div>
    </div>
  );
}
