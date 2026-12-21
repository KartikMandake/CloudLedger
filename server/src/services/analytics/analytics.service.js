import {
  analyticsScope,
  aggregateAnalytics,
  metadata,
} from './aggregation.service.js';
import {
  summarize,
  trendSeries,
  rankBreakdown,
  comparison,
  observationDays,
} from './calculations.service.js';
import { forecastFromObservations } from './forecast.service.js';

export async function getAnalytics(
  workspaceId,
  query,
  purpose = 'explorer',
  now = new Date(),
) {
  const scope = await analyticsScope(workspaceId, query, now);
  const result = await aggregateAnalytics(scope, purpose);
  const data = { meta: metadata(scope) };
  if (['explorer', 'summary'].includes(purpose))
    data.summary = summarize(result, scope);
  if (['explorer', 'trends'].includes(purpose))
    data.trends = trendSeries(result, scope);
  if (['explorer', 'heatmap'].includes(purpose))
    data.heatmap = {
      days: observationDays(result.selectedDaily || [], scope),
      missingMeaning: 'No observations; not a confirmed zero-cost day.',
    };
  if (['explorer', 'breakdown'].includes(purpose)) {
    const dimensions =
      purpose === 'explorer'
        ? [
            'provider',
            'service',
            'region',
            'account',
            'project',
            'team',
            'environment',
          ]
        : [query.groupBy];
    data.breakdowns = Object.fromEntries(
      dimensions.map((dimension) => [
        dimension,
        rankBreakdown(result[`breakdown_${dimension}`] || [], dimension, scope),
      ]),
    );
  }
  if (['explorer', 'comparison'].includes(purpose))
    data.comparison = {
      provider: comparison(result, scope, 'provider'),
      service: comparison(result, scope, 'service'),
    };
  if (purpose === 'forecast')
    data.forecast = forecastFromObservations(result, scope);
  return data;
}
