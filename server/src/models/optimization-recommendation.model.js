import mongoose from 'mongoose';
import { PROVIDERS } from '../utils/billing.js';

export const RECOMMENDATION_CATEGORIES = [
  'IDLE_COMPUTE',
  'RIGHTSIZING',
  'UNATTACHED_STORAGE',
];
export const RECOMMENDATION_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'];
export const RECOMMENDATION_STATUSES = [
  'OPEN',
  'ACCEPTED',
  'APPLIED',
  'DISMISSED',
];

const evidenceSchema = new mongoose.Schema(
  {
    summary: { type: String, required: true, maxlength: 1200 },
    observationDays: { type: Number, default: 0 },
    lookbackDays: { type: Number, default: 14 },
    averageCpuBps: { type: Number, default: null },
    peakCpuBps: { type: Number, default: null },
    averageMemoryBps: { type: Number, default: null },
    peakMemoryBps: { type: Number, default: null },
    maxDailyNetworkBytes: { type: Number, default: null },
    unattachedDays: { type: Number, default: null },
    currentConfiguration: { type: String, default: null, maxlength: 120 },
    recommendedConfiguration: { type: String, default: null, maxlength: 120 },
    currentMonthlyCostMinor: { type: Number, default: null },
    recommendedMonthlyCostMinor: { type: Number, default: null },
    suggestedAction: { type: String, required: true, maxlength: 400 },
    preconditions: { type: [String], default: [] },
    risks: { type: [String], default: [] },
    limitations: { type: [String], default: [] },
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
    cloudResourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CloudResource',
      required: true,
      immutable: true,
    },
    provider: {
      type: String,
      enum: PROVIDERS,
      required: true,
      immutable: true,
    },
    ruleId: { type: String, required: true, maxlength: 64, immutable: true },
    ruleVersion: { type: String, required: true, maxlength: 32 },
    category: {
      type: String,
      enum: RECOMMENDATION_CATEGORIES,
      required: true,
      immutable: true,
    },
    title: { type: String, required: true, maxlength: 160 },
    description: { type: String, required: true, maxlength: 600 },
    priority: {
      type: String,
      enum: RECOMMENDATION_PRIORITIES,
      required: true,
    },
    evidence: { type: evidenceSchema, required: true },
    originalEvidence: { type: evidenceSchema, required: true, immutable: true },
    estimatedMonthlySavingsMinor: { type: Number, default: null, min: 0 },
    currency: { type: String, enum: ['USD'], default: 'USD', required: true },
    estimateSource: {
      type: String,
      enum: ['SIMULATED_CATALOG', 'IMPORTED', 'UNAVAILABLE'],
      default: 'UNAVAILABLE',
      required: true,
    },
    dataQuality: {
      type: String,
      enum: ['HIGH', 'MEDIUM', 'LOW', 'REVIEW_ONLY'],
      required: true,
    },
    mutuallyExclusiveGroup: { type: String, required: true, maxlength: 120 },
    includedInSavingsTotal: { type: Boolean, default: false, required: true },
    latestEvaluationValid: { type: Boolean, default: true, required: true },
    latestOutcome: {
      type: String,
      enum: [
        'RECOMMENDED',
        'NOT_APPLICABLE',
        'STALE_EVIDENCE',
        'INSUFFICIENT_DATA',
      ],
      default: 'RECOMMENDED',
      required: true,
    },
    status: {
      type: String,
      enum: RECOMMENDATION_STATUSES,
      default: 'OPEN',
      required: true,
    },
    recurredAfterApplied: { type: Boolean, default: false },
    detectedAt: { type: Date, required: true, immutable: true },
    lastEvaluatedAt: { type: Date, required: true },
    acceptedAt: { type: Date, default: null },
    appliedAt: { type: Date, default: null },
    dismissedAt: { type: Date, default: null },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    resolutionNote: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true },
);

schema.index(
  { workspaceId: 1, cloudResourceId: 1, ruleId: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, status: 1, latestEvaluationValid: 1 });
schema.index({ workspaceId: 1, category: 1, priority: 1 });

export const OptimizationRecommendation = mongoose.model(
  'OptimizationRecommendation',
  schema,
);
