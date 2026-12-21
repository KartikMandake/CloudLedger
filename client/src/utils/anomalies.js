export const ANOMALY_SEVERITY_LABELS = {
  LOW: 'Low',
  MEDIUM: 'Medium',
  HIGH: 'High',
  CRITICAL: 'Critical',
};

export const ANOMALY_STATUS_LABELS = {
  OPEN: 'Open',
  ACKNOWLEDGED: 'Acknowledged',
  RESOLVED: 'Resolved',
  DISMISSED: 'Dismissed',
};

export const OUTCOME_LABELS = {
  ANOMALY: 'Still anomalous',
  NORMAL: 'No longer anomalous',
  INSUFFICIENT_HISTORY: 'Insufficient history',
};

export function formatRelativePct(bps) {
  if (bps == null) return 'N/A (zero baseline)';
  return `${bps > 0 ? '+' : ''}${(bps / 100).toFixed(2)}%`;
}

export function anomalyExplorerUrl(anomaly) {
  const params = new URLSearchParams({
    preset: 'custom',
    from: anomaly.evidence?.lookbackFrom || anomaly.date,
    to: anomaly.date,
    provider: anomaly.provider,
    cloudAccountId: anomaly.cloudAccountId,
    service: anomaly.service,
  });
  return `/analytics/investigate?${params.toString()}`;
}
