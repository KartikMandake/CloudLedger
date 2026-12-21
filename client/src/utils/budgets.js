export const BUDGET_STATUS_LABELS = {
  ON_TRACK: 'On track',
  WARNING: 'Warning',
  REACHED: 'Reached',
  EXCEEDED: 'Exceeded',
  NO_DATA: 'No data',
};

export const FORECAST_RISK_LABELS = {
  ON_TRACK: 'Forecast on track',
  PROJECTED_EXCEEDED: 'Projected exceeded',
  UNAVAILABLE: 'Forecast unavailable',
};

export function formatBps(bps) {
  if (bps == null) return '—';
  const pct = bps / 100;
  return `${Number.isInteger(pct) ? pct.toFixed(0) : pct.toFixed(2)}%`;
}

export function formatUtilization(bps) {
  if (bps == null) return '—';
  return `${(bps / 100).toFixed(2)}%`;
}

export function parseUsdToMinor(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ''] = trimmed.split('.');
  const value = Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
  if (!Number.isSafeInteger(value) || value <= 0) return null;
  return value;
}

export function minorToInput(minor) {
  if (!Number.isSafeInteger(minor) || minor <= 0) return '';
  const value = BigInt(minor);
  const whole = value / 100n;
  const fraction = String(value % 100n).padStart(2, '0');
  return fraction === '00' ? String(whole) : `${whole}.${fraction}`;
}

export function currentUtcMonth() {
  return new Date().toISOString().slice(0, 7);
}

export function scopeToExplorerSearch(scope = {}) {
  const params = new URLSearchParams({ preset: 'currentMonth' });
  if (scope.provider) params.set('provider', scope.provider);
  if (scope.cloudAccountId) params.set('cloudAccountId', scope.cloudAccountId);
  if (scope.service) params.set('service', scope.service);
  if (scope.region) params.set('region', scope.region);
  for (const tag of ['project', 'team', 'environment']) {
    if (scope[`${tag}Missing`]) params.set(`${tag}Missing`, 'true');
    else if (scope[tag]) params.set(tag, scope[tag]);
  }
  return params.toString();
}
