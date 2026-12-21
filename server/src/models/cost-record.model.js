import mongoose from 'mongoose';
import { MAX_COST_MINOR, SOURCES } from '../utils/billing.js';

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
    sourceKey: {
      type: String,
      required: true,
      immutable: true,
      maxlength: 64,
    },
    date: { type: Date, required: true, immutable: true },
    service: { type: String, required: true, maxlength: 120 },
    region: { type: String, required: true, maxlength: 64 },
    resourceId: { type: String, default: '', maxlength: 200 },
    costAmountMinor: {
      type: Number,
      required: true,
      min: 0,
      max: MAX_COST_MINOR,
      validate: Number.isSafeInteger,
    },
    currency: { type: String, enum: ['USD'], required: true },
    tags: {
      project: { type: String, maxlength: 80, default: '' },
      environment: { type: String, maxlength: 80, default: '' },
      team: { type: String, maxlength: 80, default: '' },
    },
    sourceType: { type: String, enum: SOURCES, required: true },
  },
  { timestamps: true },
);
schema.index(
  { workspaceId: 1, cloudAccountId: 1, sourceKey: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, cloudAccountId: 1, date: -1, _id: -1 });
schema.index({
  workspaceId: 1,
  date: -1,
  service: 1,
  region: 1,
  resourceId: 1,
});
export const CostRecord = mongoose.model('CostRecord', schema);
