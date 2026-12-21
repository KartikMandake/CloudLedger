import mongoose from 'mongoose';
import { PROVIDERS, SOURCES } from '../utils/billing.js';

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
    provider: { type: String, enum: PROVIDERS, required: true },
    sourceType: { type: String, enum: SOURCES, required: true },
    syncType: {
      type: String,
      enum: ['DEMO_MANUAL', 'DEMO_SCHEDULED', 'CSV_IMPORT'],
      required: true,
    },
    status: {
      type: String,
      enum: ['RUNNING', 'SUCCEEDED', 'FAILED'],
      required: true,
    },
    startedAt: { type: Date, required: true },
    completedAt: { type: Date, default: null },
    recordsProcessed: { type: Number, default: 0, min: 0 },
    recordsInserted: { type: Number, default: 0, min: 0 },
    recordsUpdated: { type: Number, default: 0, min: 0 },
    recordsSkipped: { type: Number, default: 0, min: 0 },
    errorSummary: { type: String, default: '', maxlength: 300 },
  },
  { timestamps: true },
);
schema.index({ workspaceId: 1, cloudAccountId: 1, startedAt: -1, _id: -1 });
schema.index({ workspaceId: 1, startedAt: -1, _id: -1 });
export const SyncLog = mongoose.model('SyncLog', schema);
