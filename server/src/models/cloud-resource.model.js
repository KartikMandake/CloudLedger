import mongoose from 'mongoose';
import { PROVIDERS, MAX_COST_MINOR } from '../utils/billing.js';

export const RESOURCE_TYPES = ['COMPUTE_INSTANCE', 'BLOCK_STORAGE'];
export const LIFECYCLE_STATES = [
  'RUNNING',
  'STOPPED',
  'TERMINATED',
  'AVAILABLE',
  'IN_USE',
  'UNKNOWN',
];
export const ATTACHMENT_STATES = [
  'ATTACHED',
  'UNATTACHED',
  'UNKNOWN',
  'NOT_APPLICABLE',
];
export const COST_ESTIMATE_SOURCES = [
  'SIMULATED_CATALOG',
  'IMPORTED',
  'UNAVAILABLE',
];
export const INVENTORY_SOURCES = ['DEMO', 'CSV_IMPORT'];

const configurationSchema = new mongoose.Schema(
  {
    instanceType: { type: String, maxlength: 64, default: null },
    vcpu: { type: Number, min: 1, max: 1024, default: null },
    memoryMiB: { type: Number, min: 1, max: 16777216, default: null },
    sizeGiB: { type: Number, min: 1, max: 1048576, default: null },
    volumeType: { type: String, maxlength: 64, default: null },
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
    externalResourceId: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 200,
      immutable: true,
    },
    provider: {
      type: String,
      enum: PROVIDERS,
      required: true,
      immutable: true,
    },
    resourceType: {
      type: String,
      enum: RESOURCE_TYPES,
      required: true,
    },
    service: { type: String, required: true, trim: true, maxlength: 120 },
    resourceName: { type: String, required: true, trim: true, maxlength: 120 },
    region: { type: String, required: true, trim: true, maxlength: 64 },
    availabilityZone: { type: String, trim: true, maxlength: 64, default: '' },
    configuration: { type: configurationSchema, default: () => ({}) },
    lifecycleState: {
      type: String,
      enum: LIFECYCLE_STATES,
      default: 'UNKNOWN',
      required: true,
    },
    attachmentState: {
      type: String,
      enum: ATTACHMENT_STATES,
      default: 'NOT_APPLICABLE',
      required: true,
    },
    unattachedSince: { type: Date, default: null },
    project: { type: String, trim: true, maxlength: 80, default: '' },
    team: { type: String, trim: true, maxlength: 80, default: '' },
    environment: { type: String, trim: true, maxlength: 80, default: '' },
    currentMonthlyCostMinor: {
      type: Number,
      default: null,
      min: 0,
      max: MAX_COST_MINOR,
      validate: {
        validator: (v) => v === null || Number.isSafeInteger(v),
        message: 'Cost must be a safe integer or null.',
      },
    },
    computeComponentCostMinor: {
      type: Number,
      default: null,
      min: 0,
      max: MAX_COST_MINOR,
      validate: {
        validator: (v) => v === null || Number.isSafeInteger(v),
        message: 'Compute cost component must be a safe integer or null.',
      },
    },
    currency: { type: String, enum: ['USD'], default: 'USD', required: true },
    costEstimateSource: {
      type: String,
      enum: COST_ESTIMATE_SOURCES,
      default: 'UNAVAILABLE',
      required: true,
    },
    dataSource: {
      type: String,
      enum: INVENTORY_SOURCES,
      required: true,
    },
    observedAt: { type: Date, required: true },
    archivedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schema.index(
  { workspaceId: 1, cloudAccountId: 1, externalResourceId: 1 },
  { unique: true },
);
schema.index({ workspaceId: 1, provider: 1, resourceType: 1, archivedAt: 1 });
schema.index({ workspaceId: 1, cloudAccountId: 1, archivedAt: 1 });

export const CloudResource = mongoose.model('CloudResource', schema);
