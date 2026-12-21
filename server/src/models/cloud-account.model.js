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
    accountName: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },
    provider: {
      type: String,
      enum: PROVIDERS,
      required: true,
      immutable: true,
    },
    sourceType: {
      type: String,
      enum: SOURCES,
      required: true,
      immutable: true,
    },
    status: {
      type: String,
      enum: ['READY', 'SYNCING', 'ERROR', 'ARCHIVED'],
      default: 'READY',
    },
    lastSyncAt: { type: Date, default: null },
    demoKey: { type: String, immutable: true },
    demoSeed: { type: String, immutable: true, select: false },
    syncLock: { type: String, default: null, select: false },
    lockExpiresAt: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);
schema.index({ workspaceId: 1, createdAt: -1, _id: -1 });
schema.index(
  { workspaceId: 1, demoKey: 1 },
  { unique: true, partialFilterExpression: { demoKey: { $type: 'string' } } },
);
export const CloudAccount = mongoose.model('CloudAccount', schema);
