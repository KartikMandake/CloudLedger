import mongoose from 'mongoose';
import { PROVIDERS, MAX_COST_MINOR } from '../utils/billing.js';

const scopeSnapshotSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: PROVIDERS, default: null },
    cloudAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CloudAccount',
      default: null,
    },
    service: { type: String, maxlength: 120, default: null },
    region: { type: String, maxlength: 64, default: null },
    project: { type: String, maxlength: 80, default: null },
    team: { type: String, maxlength: 80, default: null },
    environment: { type: String, maxlength: 80, default: null },
    projectMissing: { type: Boolean, default: false },
    teamMissing: { type: Boolean, default: false },
    environmentMissing: { type: Boolean, default: false },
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
    budgetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Budget',
      required: true,
      immutable: true,
    },
    periodKey: {
      type: String,
      required: true,
      immutable: true,
      match: /^\d{4}-\d{2}$/,
    },
    name: { type: String, required: true, maxlength: 80 },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_COST_MINOR,
      validate: Number.isSafeInteger,
    },
    currency: { type: String, enum: ['USD'], default: 'USD', required: true },
    scope: { type: scopeSnapshotSchema, required: true, default: () => ({}) },
    thresholdsBps: { type: [Number], required: true },
    observedAmountMinor: { type: Number, default: null },
    observedRecordCount: { type: Number, default: 0 },
    availableBillingDays: { type: Number, default: 0 },
    missingBillingDays: { type: Number, default: 0 },
    incompleteAccountDays: { type: Number, default: 0 },
    expectedAccountCount: { type: Number, default: 0 },
    remainingAmountMinor: { type: Number, default: null },
    overspentAmountMinor: { type: Number, default: 0 },
    utilizationBps: { type: Number, default: null },
    averageObservedDailyAmountMinor: { type: Number, default: null },
    forecastAmountMinor: { type: Number, default: null },
    forecastVarianceMinor: { type: Number, default: null },
    forecastAvailable: { type: Boolean, default: false },
    forecastMethod: { type: String, default: null },
    forecastRisk: {
      type: String,
      enum: ['ON_TRACK', 'PROJECTED_EXCEEDED', 'UNAVAILABLE'],
      default: 'UNAVAILABLE',
    },
    status: {
      type: String,
      enum: ['ON_TRACK', 'WARNING', 'REACHED', 'EXCEEDED', 'NO_DATA'],
      default: 'NO_DATA',
    },
    closedAt: { type: Date, default: null },
    evaluatedAt: { type: Date, default: null },
    evaluationError: { type: String, default: null, maxlength: 240 },
  },
  { timestamps: true },
);

schema.index({ workspaceId: 1, budgetId: 1, periodKey: 1 }, { unique: true });
schema.index({ workspaceId: 1, periodKey: -1, updatedAt: -1 });

export const BudgetPeriod = mongoose.model('BudgetPeriod', schema);
