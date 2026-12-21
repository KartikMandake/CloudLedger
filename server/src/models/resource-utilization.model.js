import mongoose from 'mongoose';
import { INVENTORY_SOURCES } from './cloud-resource.model.js';

const nullableBps = {
  type: Number,
  default: null,
  min: 0,
  max: 10000,
  validate: {
    validator: (v) => v === null || Number.isSafeInteger(v),
    message: 'Utilization bps must be an integer 0..10000 or null.',
  },
};

const nullableBytes = {
  type: Number,
  default: null,
  min: 0,
  validate: {
    validator: (v) => v === null || Number.isSafeInteger(v),
    message: 'Network bytes must be a safe non-negative integer or null.',
  },
};

const schema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Workspace',
      required: true,
      immutable: true,
    },
    cloudResourceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'CloudResource',
      required: true,
      immutable: true,
    },
    observationDate: { type: Date, required: true, immutable: true },
    dateKey: {
      type: String,
      required: true,
      match: /^\d{4}-\d{2}-\d{2}$/,
      immutable: true,
    },
    averageCpuUtilizationBps: nullableBps,
    peakCpuUtilizationBps: nullableBps,
    averageMemoryUtilizationBps: nullableBps,
    peakMemoryUtilizationBps: nullableBps,
    networkIngressBytes: nullableBytes,
    networkEgressBytes: nullableBytes,
    observationCoverage: {
      type: String,
      enum: ['COMPLETE', 'PARTIAL', 'MISSING_MEMORY', 'NO_NETWORK'],
      default: 'COMPLETE',
      required: true,
    },
    source: {
      type: String,
      enum: INVENTORY_SOURCES,
      required: true,
    },
  },
  { timestamps: true },
);

schema.index(
  { workspaceId: 1, cloudResourceId: 1, observationDate: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, observationDate: -1 });

export const ResourceUtilization = mongoose.model(
  'ResourceUtilization',
  schema,
);
