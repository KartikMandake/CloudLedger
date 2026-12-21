import mongoose from 'mongoose';
import { PROVIDERS } from '../utils/billing.js';

const contributionItemSchema = new mongoose.Schema(
  {
    key: { type: String, maxlength: 120, default: 'Unallocated' },
    amountMinor: {
      type: Number,
      required: true,
      validate: Number.isSafeInteger,
    },
    baselineAmountMinor: { type: Number, default: null },
    deltaMinor: { type: Number, default: null },
    shareBps: { type: Number, default: null },
  },
  { _id: false },
);

const historyPointSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    amountMinor: { type: Number, default: null },
    observed: { type: Boolean, required: true },
  },
  { _id: false },
);

const evidenceSchema = new mongoose.Schema(
  {
    explanation: { type: String, required: true, maxlength: 1200 },
    lookbackFrom: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
    },
    lookbackTo: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    coverageCaveat: { type: String, required: true, maxlength: 500 },
    suggestions: { type: [String], default: [] },
    series: { type: [historyPointSchema], default: [] },
    contributions: {
      region: { type: [contributionItemSchema], default: [] },
      project: { type: [contributionItemSchema], default: [] },
      team: { type: [contributionItemSchema], default: [] },
      environment: { type: [contributionItemSchema], default: [] },
    },
  },
  { _id: false },
);

const appliedThresholdsSchema = new mongoose.Schema(
  {
    lookbackDays: { type: Number, required: true },
    minObservations: { type: Number, required: true },
    zThreshold: { type: Number, required: true },
    minExcessMinor: { type: Number, required: true },
    minRelativeIncreaseBps: { type: Number, required: true },
  },
  { _id: false },
);

const schema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    cloudAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CloudAccount',
      required: true,
      immutable: true,
    },
    provider: {
      type: String,
      enum: PROVIDERS,
      required: true,
      immutable: true,
    },
    service: {
      type: String,
      required: true,
      maxlength: 120,
      immutable: true,
    },
    evaluatedDate: { type: Date, required: true, immutable: true },
    dateKey: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    actualAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    expectedAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    expectedHalfCents: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
    },
    excessAmountMinor: {
      type: Number,
      required: true,
      validate: Number.isSafeInteger,
    },
    excessHalfCents: {
      type: Number,
      required: true,
      validate: Number.isSafeInteger,
    },
    relativeIncreaseBps: { type: Number, default: null },
    historicalObservationCount: { type: Number, required: true, min: 0 },
    historicalLookbackDays: { type: Number, required: true, min: 1 },
    medianAbsoluteDeviation: { type: Number, required: true, min: 0 },
    statisticalScore: { type: Number, default: null },
    zeroMadFallback: { type: Boolean, default: false },
    detectionMethod: {
      type: String,
      default: 'rolling-median-mad',
      required: true,
    },
    methodologyVersion: {
      type: String,
      default: 'rolling-median-mad-v1',
      required: true,
    },
    appliedThresholds: { type: appliedThresholdsSchema, required: true },
    severity: {
      type: String,
      enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'],
      required: true,
    },
    severityReason: { type: String, required: true, maxlength: 360 },
    status: {
      type: String,
      enum: ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED'],
      default: 'OPEN',
      required: true,
    },
    latestDetectionValid: { type: Boolean, default: true, required: true },
    latestOutcome: {
      type: String,
      enum: ['ANOMALY', 'NORMAL', 'INSUFFICIENT_HISTORY'],
      default: 'ANOMALY',
      required: true,
    },
    detectedAt: { type: Date, required: true, immutable: true },
    lastEvaluatedAt: { type: Date, required: true },
    acknowledgedAt: { type: Date, default: null },
    acknowledgedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolvedAt: { type: Date, default: null },
    resolvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolutionNote: { type: String, default: '', maxlength: 500 },
    originalEvidence: { type: evidenceSchema, required: true, immutable: true },
    evidence: { type: evidenceSchema, required: true },
  },
  { timestamps: true },
);

schema.index(
  { workspaceId: 1, cloudAccountId: 1, service: 1, evaluatedDate: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, evaluatedDate: -1, _id: -1 });
schema.index({ workspaceId: 1, status: 1, severity: 1, evaluatedDate: -1 });

export const Anomaly = mongoose.model('Anomaly', schema);
