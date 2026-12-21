import mongoose from 'mongoose';
import { Anomaly } from '../models/anomaly.model.js';
import { CloudAccount } from '../models/cloud-account.model.js';
import { AppError } from '../utils/app-error.js';
import { isAllowedTransition } from '../utils/anomaly.js';
import { formatHalfCentsUsd } from '../utils/anomaly.js';

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function serializeAnomaly(
  doc,
  accountMap = new Map(),
  includeEvidence = false,
) {
  const account = accountMap.get(String(doc.cloudAccountId));
  const base = {
    id: String(doc._id),
    cloudAccountId: String(doc.cloudAccountId),
    accountName: account?.accountName || 'Account',
    provider: doc.provider,
    service: doc.service,
    date: doc.dateKey,
    actualAmountMinor: doc.actualAmountMinor,
    expectedAmountMinor: doc.expectedAmountMinor,
    expectedDisplay: formatHalfCentsUsd(doc.expectedHalfCents),
    excessAmountMinor: doc.excessAmountMinor,
    excessDisplay: formatHalfCentsUsd(doc.excessHalfCents),
    relativeIncreaseBps: doc.relativeIncreaseBps,
    historicalObservationCount: doc.historicalObservationCount,
    historicalLookbackDays: doc.historicalLookbackDays,
    medianAbsoluteDeviation: doc.medianAbsoluteDeviation,
    statisticalScore: doc.statisticalScore,
    zeroMadFallback: Boolean(doc.zeroMadFallback),
    detectionMethod: doc.detectionMethod,
    methodologyVersion: doc.methodologyVersion,
    appliedThresholds: doc.appliedThresholds,
    severity: doc.severity,
    severityReason: doc.severityReason,
    status: doc.status,
    latestDetectionValid: Boolean(doc.latestDetectionValid),
    latestOutcome: doc.latestOutcome,
    detectedAt: doc.detectedAt,
    lastEvaluatedAt: doc.lastEvaluatedAt,
    acknowledgedAt: doc.acknowledgedAt,
    resolvedAt: doc.resolvedAt,
    resolutionNote: doc.resolutionNote || '',
  };
  if (includeEvidence) {
    base.evidence = doc.evidence;
    base.originalEvidence = doc.originalEvidence;
  }
  return base;
}

async function loadAccountMap(workspaceId) {
  const accounts = await CloudAccount.find({ workspaceId })
    .select('_id accountName provider status')
    .limit(1000)
    .lean();
  return new Map(accounts.map((a) => [String(a._id), a]));
}

function buildFilter(workspaceId, query) {
  const filter = { workspaceId };
  if (query.from || query.to) {
    filter.dateKey = {};
    if (query.from) filter.dateKey.$gte = query.from;
    if (query.to) filter.dateKey.$lte = query.to;
  }
  if (query.provider) filter.provider = query.provider;
  if (query.cloudAccountId)
    filter.cloudAccountId = new mongoose.Types.ObjectId(query.cloudAccountId);
  if (query.service && query.search) {
    filter.$and = [
      { service: query.service },
      { service: { $regex: escapeRegex(query.search), $options: 'i' } },
    ];
  } else if (query.service) {
    filter.service = query.service;
  } else if (query.search) {
    filter.service = { $regex: escapeRegex(query.search), $options: 'i' };
  }
  if (query.severity) filter.severity = query.severity;
  if (query.status) filter.status = query.status;
  if (query.validOnly === 'true') filter.latestDetectionValid = true;
  return filter;
}

const SEVERITY_ORDER = { LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };

export async function listAnomalies(workspaceId, query) {
  const filter = buildFilter(workspaceId, query);
  const accountMap = await loadAccountMap(workspaceId);
  const dir = query.order === 'asc' ? 1 : -1;

  const sortField = {
    date: { evaluatedDate: dir, _id: dir },
    excess: { excessHalfCents: dir, _id: dir },
    actual: { actualAmountMinor: dir, _id: dir },
    detectedAt: { detectedAt: dir, _id: dir },
    severity: { evaluatedDate: -1, _id: -1 },
  }[query.sortBy];

  const [total, rawItems] = await Promise.all([
    Anomaly.countDocuments(filter),
    Anomaly.find(filter)
      .sort(sortField)
      .skip(query.sortBy === 'severity' ? 0 : (query.page - 1) * query.limit)
      .limit(query.sortBy === 'severity' ? 500 : query.limit)
      .lean(),
  ]);

  let items = rawItems;
  if (query.sortBy === 'severity') {
    items = [...rawItems]
      .sort(
        (a, b) =>
          dir * (SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]) ||
          b.excessHalfCents - a.excessHalfCents,
      )
      .slice((query.page - 1) * query.limit, query.page * query.limit);
  }

  return {
    items: items.map((doc) => serializeAnomaly(doc, accountMap, false)),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      pages: Math.ceil(total / query.limit),
    },
    accounts: [...accountMap.values()].map((a) => ({
      id: String(a._id),
      name: a.accountName,
      provider: a.provider,
      status: a.status,
    })),
  };
}

export async function getAnomalySummary(workspaceId, query) {
  const filter = buildFilter(workspaceId, query);
  const [agg] = await Anomaly.aggregate([
    { $match: filter },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        openCount: {
          $sum: { $cond: [{ $eq: ['$status', 'OPEN'] }, 1, 0] },
        },
        highOrCriticalCount: {
          $sum: {
            $cond: [{ $in: ['$severity', ['HIGH', 'CRITICAL']] }, 1, 0],
          },
        },
        acknowledgedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'ACKNOWLEDGED'] }, 1, 0] },
        },
        resolvedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'RESOLVED'] }, 1, 0] },
        },
        dismissedCount: {
          $sum: { $cond: [{ $eq: ['$status', 'DISMISSED'] }, 1, 0] },
        },
        estimatedExcessMinor: { $sum: '$excessAmountMinor' },
        latestDetectedAt: { $max: '$detectedAt' },
        latestEvaluatedAt: { $max: '$lastEvaluatedAt' },
      },
    },
  ]);

  return {
    total: agg?.total || 0,
    openCount: agg?.openCount || 0,
    highOrCriticalCount: agg?.highOrCriticalCount || 0,
    acknowledgedCount: agg?.acknowledgedCount || 0,
    resolvedCount: agg?.resolvedCount || 0,
    dismissedCount: agg?.dismissedCount || 0,
    estimatedExcessMinor: agg?.estimatedExcessMinor || 0,
    excessLabel:
      'Statistical deviation estimate across selected canonical anomalies; not verified wasted spend or guaranteed savings.',
    latestDetectedAt: agg?.latestDetectedAt || null,
    latestEvaluatedAt: agg?.latestEvaluatedAt || null,
  };
}

export async function getAnomalyDetail(workspaceId, anomalyId) {
  const doc = await Anomaly.findOne({ _id: anomalyId, workspaceId }).lean();
  if (!doc) throw new AppError('Anomaly not found.', 404, 'ANOMALY_NOT_FOUND');
  const accountMap = await loadAccountMap(workspaceId);
  return { anomaly: serializeAnomaly(doc, accountMap, true) };
}

export async function getAnomalyEvidence(workspaceId, anomalyId) {
  const doc = await Anomaly.findOne({ _id: anomalyId, workspaceId })
    .select(
      'evidence originalEvidence detectionMethod methodologyVersion appliedThresholds latestDetectionValid latestOutcome lastEvaluatedAt detectedAt',
    )
    .lean();
  if (!doc) throw new AppError('Anomaly not found.', 404, 'ANOMALY_NOT_FOUND');
  return {
    detectionMethod: doc.detectionMethod,
    methodologyVersion: doc.methodologyVersion,
    appliedThresholds: doc.appliedThresholds,
    latestDetectionValid: Boolean(doc.latestDetectionValid),
    latestOutcome: doc.latestOutcome,
    detectedAt: doc.detectedAt,
    lastEvaluatedAt: doc.lastEvaluatedAt,
    evidence: doc.evidence,
    originalEvidence: doc.originalEvidence,
  };
}

export async function updateAnomalyStatus(
  workspaceId,
  userId,
  anomalyId,
  input,
  now = new Date(),
) {
  const current = await Anomaly.findOne({ _id: anomalyId, workspaceId });
  if (!current)
    throw new AppError('Anomaly not found.', 404, 'ANOMALY_NOT_FOUND');
  if (!isAllowedTransition(current.status, input.status)) {
    throw new AppError(
      `Invalid status transition from ${current.status} to ${input.status}.`,
      400,
      'INVALID_TRANSITION',
    );
  }
  const updates = {
    status: input.status,
  };
  if (input.note !== undefined) updates.resolutionNote = input.note;
  if (input.status === 'ACKNOWLEDGED') {
    updates.acknowledgedAt = current.acknowledgedAt || now;
    updates.acknowledgedBy = current.acknowledgedBy || userId;
  }
  if (input.status === 'RESOLVED' || input.status === 'DISMISSED') {
    updates.resolvedAt = now;
    updates.resolvedBy = userId;
  }
  if (input.status === 'OPEN') {
    updates.resolvedAt = null;
    updates.resolvedBy = null;
  }

  const updated = await Anomaly.findOneAndUpdate(
    { _id: anomalyId, workspaceId },
    { $set: updates },
    { returnDocument: 'after' },
  ).lean();
  const accountMap = await loadAccountMap(workspaceId);
  return { anomaly: serializeAnomaly(updated, accountMap, true) };
}
