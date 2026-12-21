import mongoose from 'mongoose';
import { MAX_COST_MINOR } from '../utils/billing.js';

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
    budgetPeriodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'BudgetPeriod',
      required: true,
      immutable: true,
    },
    periodKey: {
      type: String,
      required: true,
      immutable: true,
      match: /^\d{4}-\d{2}$/,
    },
    budgetName: { type: String, required: true, maxlength: 80 },
    thresholdBasisPoints: {
      type: Number,
      required: true,
      min: 1,
      max: 100000,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    observedAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    limitAmountMinor: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_COST_MINOR,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    utilizationBps: {
      type: Number,
      required: true,
      min: 0,
      validate: Number.isSafeInteger,
      immutable: true,
    },
    currency: { type: String, enum: ['USD'], default: 'USD', required: true },
    statusAtTrigger: {
      type: String,
      enum: ['ON_TRACK', 'WARNING', 'REACHED', 'EXCEEDED'],
      required: true,
      immutable: true,
    },
    message: { type: String, required: true, maxlength: 360, immutable: true },
    readAt: { type: Date, default: null },
    readBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true },
);

schema.index(
  { workspaceId: 1, budgetId: 1, periodKey: 1, thresholdBasisPoints: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, readAt: 1, createdAt: -1, _id: -1 });
schema.index({ workspaceId: 1, budgetId: 1, createdAt: -1, _id: -1 });

export const BudgetAlert = mongoose.model('BudgetAlert', schema);
