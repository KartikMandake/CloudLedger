import mongoose from 'mongoose';
import { PROVIDERS, MAX_COST_MINOR } from '../utils/billing.js';

const scopeSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: PROVIDERS, default: null },
    cloudAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CloudAccount',
      default: null,
    },
    service: { type: String, trim: true, maxlength: 120, default: null },
    region: { type: String, trim: true, maxlength: 64, default: null },
    project: { type: String, trim: true, maxlength: 80, default: null },
    team: { type: String, trim: true, maxlength: 80, default: null },
    environment: { type: String, trim: true, maxlength: 80, default: null },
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
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    description: {
      type: String,
      trim: true,
      maxlength: 280,
      default: '',
    },
    amountMinor: {
      type: Number,
      required: true,
      min: 1,
      max: MAX_COST_MINOR,
      validate: Number.isSafeInteger,
    },
    currency: { type: String, enum: ['USD'], default: 'USD', required: true },
    periodType: {
      type: String,
      enum: ['monthly'],
      default: 'monthly',
      required: true,
      immutable: true,
    },
    scope: { type: scopeSchema, required: true, default: () => ({}) },
    thresholdsBps: {
      type: [Number],
      required: true,
      default: () => [5000, 8000, 10000],
      validate: {
        validator: (values) =>
          Array.isArray(values) &&
          values.length >= 1 &&
          values.length <= 10 &&
          values.every(
            (v) => Number.isSafeInteger(v) && v >= 1 && v <= 100000,
          ) &&
          new Set(values).size === values.length,
        message:
          'Thresholds must be 1–10 unique integer basis-point values between 1 and 100000.',
      },
    },
    startMonth: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}$/,
    },
    onboardingKey: {
      type: String,
      immutable: true,
      maxlength: 64,
    },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index({ workspaceId: 1, archivedAt: 1, createdAt: -1, _id: -1 });
schema.index({ workspaceId: 1, startMonth: 1, archivedAt: 1 });
schema.index(
  { workspaceId: 1, onboardingKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      onboardingKey: { $type: 'string' },
      archivedAt: null,
    },
  },
);

export const Budget = mongoose.model('Budget', schema);
