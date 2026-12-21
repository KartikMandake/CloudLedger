import { performance } from 'node:perf_hooks';
import { Anomaly } from '../models/anomaly.model.js';
import { CloudAccount } from '../models/cloud-account.model.js';
import { CostRecord } from '../models/cost-record.model.js';
import { AppError } from '../utils/app-error.js';
import { utcToday } from '../utils/billing.js';
import {
  addDays,
  daysBetween,
  enumerateDays,
} from '../utils/analytics-dates.js';
import { percentageBps, safeInteger } from '../utils/analytics-money.js';
import {
  COVERAGE_CAVEAT,
  DEFAULT_ANOMALY_CONFIG,
  DETECTION_METHOD,
  INVESTIGATION_SUGGESTIONS,
  METHODOLOGY_VERSION,
  buildExplanation,
  evaluateObservation,
} from '../utils/anomaly.js';

export const MAX_ACCOUNTS = 1000;
export const MAX_SERIES = 500;
export const MAX_DAILY_CELLS = 20000;
export const MAX_MANUAL_SCAN_DAYS = 90;
export const AUTO_SCAN_DAYS = 30;
export const MAX_CONTRIBUTIONS = 10;

const activeWorkspaces = new Set();

function toUtcDate(dateKey) {
  return new Date(`${dateKey}T00:00:00.000Z`);
}

function defaultScanWindow(now = new Date(), days = AUTO_SCAN_DAYS) {
  const today = toUtcDate(utcToday(now));
  const yesterday = addDays(today, -1);
  const from = addDays(yesterday, -(days - 1));
  return { today, from, to: yesterday };
}

function resolveScanBounds({ from, to, now = new Date(), manual = false }) {
  const today = toUtcDate(utcToday(now));
  const yesterday = addDays(today, -1);
  const maxDays = manual ? MAX_MANUAL_SCAN_DAYS : AUTO_SCAN_DAYS;
  let start;
  let end;
  if (from && to) {
    start = toUtcDate(from);
    end = toUtcDate(to);
  } else {
    const def = defaultScanWindow(now, AUTO_SCAN_DAYS);
    start = def.from;
    end = def.to;
  }
  const skippedFutureDates = end >= today ? daysBetween(today, end) : 0;
  if (end >= today) end = yesterday;
  if (start > end) {
    return {
      today,
      from: start,
      to: end,
      empty: true,
      skippedFutureDates,
      skippedOlderDates: 0,
    };
  }
  const totalDays = daysBetween(start, end);
  let skippedOlderDates = 0;
  if (totalDays > maxDays) {
    skippedOlderDates = totalDays - maxDays;
    start = addDays(end, -(maxDays - 1));
  }
  return {
    today,
    from: start,
    to: end,
    empty: false,
    skippedFutureDates,
    skippedOlderDates,
  };
}

async function computeContributions(
  workspaceId,
  cloudAccountId,
  service,
  evaluatedDate,
  lookbackFromDate,
  lookbackToDate,
  actualTotal,
) {
  const dims = [
    ['region', '$region'],
    ['project', { $ifNull: ['$tags.project', ''] }],
    ['team', { $ifNull: ['$tags.team', ''] }],
    ['environment', { $ifNull: ['$tags.environment', ''] }],
  ];
  const facets = {};
  for (const [name, expr] of dims) {
    facets[`cur_${name}`] = [
      { $match: { date: evaluatedDate } },
      { $group: { _id: expr, amount: { $sum: '$costAmountMinor' } } },
      { $sort: { amount: -1, _id: 1 } },
      { $limit: MAX_CONTRIBUTIONS },
    ];
    facets[`hist_${name}`] = [
      {
        $match: {
          date: { $gte: lookbackFromDate, $lte: lookbackToDate },
        },
      },
      {
        $group: {
          _id: { dim: expr, date: '$date' },
          amount: { $sum: '$costAmountMinor' },
        },
      },
      {
        $group: {
          _id: '$_id.dim',
          avgAmount: { $avg: '$amount' },
        },
      },
      { $limit: 50 },
    ];
  }

  const [result] = await CostRecord.aggregate([
    {
      $match: {
        workspaceId,
        cloudAccountId,
        service,
        date: { $gte: lookbackFromDate, $lte: evaluatedDate },
      },
    },
    { $facet: facets },
  ]).option({ maxTimeMS: 10000 });

  const out = {};
  for (const [name] of dims) {
    const histMap = new Map(
      (result?.[`hist_${name}`] || []).map((row) => [
        row._id === '' || row._id === null ? 'Unallocated' : String(row._id),
        Math.round(row.avgAmount || 0),
      ]),
    );
    out[name] = (result?.[`cur_${name}`] || []).map((row) => {
      const key =
        row._id === '' || row._id === null ? 'Unallocated' : String(row._id);
      const amountMinor = safeInteger(row.amount);
      const baselineAmountMinor = histMap.has(key) ? histMap.get(key) : null;
      return {
        key,
        amountMinor,
        baselineAmountMinor,
        deltaMinor:
          baselineAmountMinor === null
            ? null
            : safeInteger(amountMinor - baselineAmountMinor),
        shareBps: percentageBps(amountMinor, actualTotal),
      };
    });
  }
  return out;
}

export async function detectAnomalies(
  workspaceId,
  {
    from,
    to,
    cloudAccountId = null,
    lookbackDays = DEFAULT_ANOMALY_CONFIG.lookbackDays,
    manual = false,
    now = new Date(),
  } = {},
) {
  const wsKey = String(workspaceId);
  if (activeWorkspaces.has(wsKey)) {
    throw new AppError(
      'Anomaly evaluation is already running for this workspace. Try again shortly.',
      409,
      'EVALUATION_BUSY',
    );
  }
  activeWorkspaces.add(wsKey);
  const startedAt = performance.now();

  try {
    const config = {
      ...DEFAULT_ANOMALY_CONFIG,
      lookbackDays,
    };
    const bounds = resolveScanBounds({ from, to, now, manual });
    if (bounds.empty) {
      return {
        evaluatedFrom: null,
        evaluatedTo: null,
        evaluatedDates: 0,
        seriesEvaluated: 0,
        insufficientHistoryCount: 0,
        anomaliesDetected: 0,
        anomaliesCreated: 0,
        anomaliesUpdated: 0,
        anomaliesInvalidated: 0,
        skippedFutureDates: bounds.skippedFutureDates,
        skippedOlderDates: bounds.skippedOlderDates,
        truncatedSeries: false,
        aggregationMs: 0,
        baselineMs: 0,
        totalMs: Number((performance.now() - startedAt).toFixed(2)),
        lastEvaluatedAt: now.toISOString(),
      };
    }

    const accountFilter = { workspaceId };
    if (cloudAccountId) accountFilter._id = cloudAccountId;
    const accounts = await CloudAccount.find(accountFilter)
      .select('_id accountName provider status')
      .limit(MAX_ACCOUNTS + 1)
      .lean();
    if (accounts.length > MAX_ACCOUNTS) {
      throw new AppError(
        'Too many cloud accounts for a single anomaly evaluation pass (limit 1000).',
        422,
        'ANOMALY_LIMIT',
      );
    }
    const accountMap = new Map(accounts.map((a) => [String(a._id), a]));
    const historyFrom = addDays(bounds.from, -config.lookbackDays);

    const aggStart = performance.now();
    let dailyRows;
    try {
      dailyRows = await CostRecord.aggregate([
        {
          $match: {
            workspaceId,
            cloudAccountId: { $in: accounts.map((a) => a._id) },
            // Strictly exclude the incomplete current UTC day and future dates.
            date: { $gte: historyFrom, $lte: bounds.to },
          },
        },
        {
          $group: {
            _id: {
              account: '$cloudAccountId',
              service: '$service',
              date: '$date',
            },
            amount: { $sum: '$costAmountMinor' },
          },
        },
        { $sort: { '_id.account': 1, '_id.service': 1, '_id.date': 1 } },
        { $limit: MAX_DAILY_CELLS + 1 },
      ]).option({ maxTimeMS: 15000 });
    } catch (error) {
      if (error.code === 50) {
        throw new AppError(
          'Anomaly aggregation timed out. Narrow the date range or account scope.',
          503,
          'ANOMALY_TIMEOUT',
        );
      }
      throw error;
    }
    const aggregationMs = Number((performance.now() - aggStart).toFixed(2));
    if (dailyRows.length > MAX_DAILY_CELLS) {
      throw new AppError(
        'Too many daily account-service observations (limit 20000). Narrow the date range or account.',
        422,
        'ANOMALY_LIMIT',
      );
    }

    // Group aggregated rows into canonical account-service maps of dateKey -> cents.
    const seriesMap = new Map();
    for (const row of dailyRows) {
      const accountIdStr = String(row._id.account);
      const service = row._id.service;
      const key = `${accountIdStr}\0${service}`;
      if (!seriesMap.has(key)) {
        seriesMap.set(key, {
          accountId: row._id.account,
          accountIdStr,
          service,
          byDate: new Map(),
        });
      }
      seriesMap
        .get(key)
        .byDate.set(utcToday(row._id.date), safeInteger(row.amount));
    }

    let truncatedSeries = false;
    const allSeries = [...seriesMap.values()];
    const activeSeries =
      allSeries.length > MAX_SERIES
        ? ((truncatedSeries = true), allSeries.slice(0, MAX_SERIES))
        : allSeries;

    const evalDateKeys = enumerateDays(bounds.from, bounds.to);
    const existingAnomalies = await Anomaly.find({
      workspaceId,
      cloudAccountId: { $in: accounts.map((a) => a._id) },
      evaluatedDate: { $gte: bounds.from, $lte: bounds.to },
    })
      .select('_id cloudAccountId service evaluatedDate dateKey status')
      .lean();
    const existingMap = new Map(
      existingAnomalies.map((doc) => [
        `${String(doc.cloudAccountId)}\0${doc.service}\0${doc.dateKey}`,
        doc,
      ]),
    );

    const calcStart = performance.now();
    let insufficientHistoryCount = 0;
    let anomaliesDetected = 0;
    let anomaliesCreated = 0;
    let anomaliesUpdated = 0;
    let anomaliesInvalidated = 0;

    for (const series of activeSeries) {
      const account = accountMap.get(series.accountIdStr);
      if (!account) continue;

      for (const dateKey of evalDateKeys) {
        if (!series.byDate.has(dateKey)) continue; // Missing day: never zero-fill.
        const actual = series.byDate.get(dateKey);
        const evalDate = toUtcDate(dateKey);
        const lookbackFromDate = addDays(evalDate, -config.lookbackDays);
        const lookbackToDate = addDays(evalDate, -1);
        const lookbackKeys = enumerateDays(lookbackFromDate, lookbackToDate);

        // Strictly historical observations only (excludes evalDate & future).
        const historicalValues = [];
        const chartSeries = [];
        for (const hKey of lookbackKeys) {
          if (series.byDate.has(hKey)) {
            const val = series.byDate.get(hKey);
            historicalValues.push(val);
            chartSeries.push({ date: hKey, amountMinor: val, observed: true });
          } else {
            chartSeries.push({
              date: hKey,
              amountMinor: null,
              observed: false,
            });
          }
        }
        chartSeries.push({
          date: dateKey,
          amountMinor: actual,
          observed: true,
        });

        const evaluation = evaluateObservation(
          actual,
          historicalValues,
          config,
        );
        const existingKey = `${series.accountIdStr}\0${series.service}\0${dateKey}`;
        const existing = existingMap.get(existingKey);

        if (evaluation.outcome === 'INSUFFICIENT_HISTORY') {
          insufficientHistoryCount += 1;
          if (existing) {
            // Do NOT resolve or delete a previously flagged anomaly on insufficient history.
            await Anomaly.updateOne(
              { _id: existing._id, workspaceId },
              {
                $set: {
                  latestOutcome: 'INSUFFICIENT_HISTORY',
                  lastEvaluatedAt: now,
                },
              },
            );
            anomaliesUpdated += 1;
          }
          continue;
        }

        const lookbackFrom = utcToday(lookbackFromDate);
        const lookbackTo = utcToday(lookbackToDate);

        if (!evaluation.isAnomaly) {
          if (existing) {
            const revisedExplanation = `Reevaluated on ${now.toISOString()}: ${account.provider} ${series.service} on ${dateKey} UTC no longer meets configured anomaly thresholds (actual $${(actual / 100).toFixed(2)}, baseline $${(evaluation.expectedAmountMinor / 100).toFixed(2)}). Historical evidence and lifecycle status are preserved.`;
            await Anomaly.updateOne(
              { _id: existing._id, workspaceId },
              {
                $set: {
                  latestDetectionValid: false,
                  latestOutcome: 'NORMAL',
                  lastEvaluatedAt: now,
                  'evidence.explanation': revisedExplanation,
                  'evidence.series': chartSeries,
                },
              },
            );
            anomaliesInvalidated += 1;
            anomaliesUpdated += 1;
          }
          continue;
        }

        anomaliesDetected += 1;
        const explanation = buildExplanation({
          provider: account.provider,
          service: series.service,
          dateKey,
          result: evaluation,
          lookbackFrom,
          lookbackTo,
          config,
        });
        const contributions = await computeContributions(
          workspaceId,
          series.accountId,
          series.service,
          evalDate,
          lookbackFromDate,
          lookbackToDate,
          actual,
        );
        const evidence = {
          explanation,
          lookbackFrom,
          lookbackTo,
          coverageCaveat: COVERAGE_CAVEAT,
          suggestions: [...INVESTIGATION_SUGGESTIONS],
          series: chartSeries,
          contributions,
        };

        try {
          const outcome = await Anomaly.updateOne(
            {
              workspaceId,
              cloudAccountId: series.accountId,
              service: series.service,
              evaluatedDate: evalDate,
            },
            {
              $setOnInsert: {
                workspaceId,
                cloudAccountId: series.accountId,
                provider: account.provider,
                service: series.service,
                evaluatedDate: evalDate,
                dateKey,
                status: 'OPEN',
                detectedAt: now,
                originalEvidence: evidence,
              },
              $set: {
                actualAmountMinor: evaluation.actualAmountMinor,
                expectedAmountMinor: evaluation.expectedAmountMinor,
                expectedHalfCents: evaluation.expectedHalfCents,
                excessAmountMinor: evaluation.excessAmountMinor,
                excessHalfCents: evaluation.excessHalfCents,
                relativeIncreaseBps: evaluation.relativeIncreaseBps,
                historicalObservationCount:
                  evaluation.historicalObservationCount,
                historicalLookbackDays: evaluation.historicalLookbackDays,
                medianAbsoluteDeviation: evaluation.medianAbsoluteDeviation,
                statisticalScore: evaluation.statisticalScore,
                zeroMadFallback: evaluation.zeroMadFallback,
                detectionMethod: DETECTION_METHOD,
                methodologyVersion: METHODOLOGY_VERSION,
                appliedThresholds: config,
                severity: evaluation.severity,
                severityReason: evaluation.severityReason,
                latestDetectionValid: true,
                latestOutcome: 'ANOMALY',
                lastEvaluatedAt: now,
                evidence,
              },
            },
            { upsert: true },
          );
          if (outcome.upsertedCount > 0) anomaliesCreated += 1;
          else anomaliesUpdated += 1;
        } catch (error) {
          if (error.code !== 11000) throw error;
          anomaliesUpdated += 1;
        }
      }
    }

    const baselineMs = Number((performance.now() - calcStart).toFixed(2));
    return {
      evaluatedFrom: utcToday(bounds.from),
      evaluatedTo: utcToday(bounds.to),
      evaluatedDates: evalDateKeys.length,
      seriesEvaluated: activeSeries.length,
      insufficientHistoryCount,
      anomaliesDetected,
      anomaliesCreated,
      anomaliesUpdated,
      anomaliesInvalidated,
      skippedFutureDates: bounds.skippedFutureDates,
      skippedOlderDates: bounds.skippedOlderDates,
      truncatedSeries,
      aggregationMs,
      baselineMs,
      totalMs: Number((performance.now() - startedAt).toFixed(2)),
      lastEvaluatedAt: now.toISOString(),
    };
  } finally {
    activeWorkspaces.delete(wsKey);
  }
}

export async function detectWorkspaceAnomaliesSafe(
  workspaceId,
  {
    reason = 'billing_sync',
    from,
    to,
    cloudAccountId = null,
    now = new Date(),
  } = {},
) {
  try {
    const result = await detectAnomalies(workspaceId, {
      from,
      to,
      cloudAccountId,
      manual: false,
      now,
    });
    if (result.anomaliesCreated > 0 || result.anomaliesInvalidated > 0) {
      console.info(
        JSON.stringify({
          event: 'anomaly.evaluation.completed',
          workspaceId: String(workspaceId),
          reason,
          evaluatedFrom: result.evaluatedFrom,
          evaluatedTo: result.evaluatedTo,
          anomaliesCreated: result.anomaliesCreated,
          anomaliesDetected: result.anomaliesDetected,
        }),
      );
    }
    return { ok: true, ...result };
  } catch (error) {
    console.error(
      JSON.stringify({
        event: 'anomaly.evaluation.failed',
        workspaceId: String(workspaceId),
        reason,
        code: error instanceof AppError ? error.code : 'ANOMALY_EVAL_FAILED',
      }),
    );
    return {
      ok: false,
      error: error instanceof AppError ? error.code : 'ANOMALY_EVAL_FAILED',
    };
  }
}
