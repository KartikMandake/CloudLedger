import { z } from 'zod';
import {
  PROVIDERS,
  MAX_COST_MINOR,
  hasControlCharacters,
} from '../utils/billing.js';
import { objectId, readQuery } from './billing.validator.js';
import {
  ATTACHMENT_STATES,
  LIFECYCLE_STATES,
  RESOURCE_TYPES,
} from '../models/cloud-resource.model.js';
import {
  RECOMMENDATION_CATEGORIES,
  RECOMMENDATION_PRIORITIES,
  RECOMMENDATION_STATUSES,
} from '../models/optimization-recommendation.model.js';
import { isValidUtcDateKey } from '../utils/analytics-dates.js';
import { AppError } from '../utils/app-error.js';

const safeStr = (min, max) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine(
      (v) => !hasControlCharacters(v),
      'Control characters are not allowed.',
    );

export const resourceListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    provider: z.enum(PROVIDERS).optional(),
    cloudAccountId: objectId.optional(),
    resourceType: z.enum(RESOURCE_TYPES).optional(),
    lifecycleState: z.enum(LIFECYCLE_STATES).optional(),
    attachmentState: z.enum(ATTACHMENT_STATES).optional(),
    search: z.string().trim().max(80).default(''),
  })
  .strict();

export const utilizationQuerySchema = z
  .object({
    days: z.coerce.number().int().min(1).max(90).default(14),
  })
  .strict();

export const recommendationListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    provider: z.enum(PROVIDERS).optional(),
    cloudAccountId: objectId.optional(),
    category: z.enum(RECOMMENDATION_CATEGORIES).optional(),
    priority: z.enum(RECOMMENDATION_PRIORITIES).optional(),
    status: z.enum(RECOMMENDATION_STATUSES).optional(),
    validOnly: z.enum(['true', 'false']).default('false'),
    sortBy: z
      .enum(['savings', 'priority', 'detectedAt', 'category'])
      .default('savings'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const recommendationStatusSchema = z
  .object({
    status: z.enum(RECOMMENDATION_STATUSES),
    note: z
      .string()
      .trim()
      .max(500)
      .refine(
        (v) => !hasControlCharacters(v),
        'Control characters are not allowed.',
      )
      .optional()
      .default(''),
  })
  .strict();

export const recommendationEvaluateSchema = z
  .object({
    cloudAccountId: objectId.optional(),
  })
  .strict();

const importResourceItemSchema = z
  .object({
    externalResourceId: safeStr(1, 200),
    resourceType: z.enum(RESOURCE_TYPES),
    service: safeStr(1, 120),
    resourceName: safeStr(1, 120),
    region: safeStr(1, 64),
    availabilityZone: z.string().trim().max(64).optional().default(''),
    lifecycleState: z.enum(LIFECYCLE_STATES).default('UNKNOWN'),
    attachmentState: z.enum(ATTACHMENT_STATES).default('NOT_APPLICABLE'),
    unattachedSince: z
      .string()
      .refine(isValidUtcDateKey, 'Use a valid UTC calendar date (YYYY-MM-DD).')
      .nullable()
      .optional(),
    project: z.string().trim().max(80).optional().default(''),
    team: z.string().trim().max(80).optional().default(''),
    environment: z.string().trim().max(80).optional().default(''),
    currentMonthlyCostMinor: z
      .number()
      .int()
      .min(0)
      .max(MAX_COST_MINOR)
      .nullable()
      .optional(),
    computeComponentCostMinor: z
      .number()
      .int()
      .min(0)
      .max(MAX_COST_MINOR)
      .nullable()
      .optional(),
    configuration: z
      .object({
        instanceType: z.string().trim().max(64).nullable().optional(),
        vcpu: z.number().int().min(1).max(1024).nullable().optional(),
        memoryMiB: z.number().int().min(1).max(16777216).nullable().optional(),
        sizeGiB: z.number().int().min(1).max(1048576).nullable().optional(),
        volumeType: z.string().trim().max(64).nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const importUtilizationItemSchema = z
  .object({
    externalResourceId: safeStr(1, 200),
    date: z
      .string()
      .refine(isValidUtcDateKey, 'Use a valid UTC calendar date (YYYY-MM-DD).'),
    averageCpuUtilizationBps: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .nullable()
      .optional(),
    peakCpuUtilizationBps: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .nullable()
      .optional(),
    averageMemoryUtilizationBps: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .nullable()
      .optional(),
    peakMemoryUtilizationBps: z
      .number()
      .int()
      .min(0)
      .max(10000)
      .nullable()
      .optional(),
    networkIngressBytes: z.number().int().min(0).nullable().optional(),
    networkEgressBytes: z.number().int().min(0).nullable().optional(),
  })
  .strict();

export const resourceImportSchema = z
  .object({
    cloudAccountId: objectId,
    resources: z
      .array(importResourceItemSchema)
      .max(200)
      .optional()
      .default([]),
    utilization: z
      .array(importUtilizationItemSchema)
      .max(1000)
      .optional()
      .default([]),
  })
  .strict()
  .refine(
    (v) => v.resources.length > 0 || v.utilization.length > 0,
    'Provide at least one resource or utilization observation.',
  );

export const advisorQuerySchema = z
  .object({
    category: z
      .enum([
        'BUDGET_RISK',
        'SPEND_ANOMALY',
        'RESOURCE_OPTIMIZATION',
        'COST_ALLOCATION',
        'DATA_QUALITY',
      ])
      .optional(),
    limit: z.coerce.number().int().min(1).max(50).default(20),
  })
  .strict();

export const readOptimizationQuery = (schema, req) => readQuery(schema, req);

export function validateResourceId(id) {
  if (!objectId.safeParse(id).success)
    throw new AppError('Invalid resource ID.', 400, 'INVALID_RESOURCE_ID');
}

export function validateRecommendationId(id) {
  if (!objectId.safeParse(id).success)
    throw new AppError(
      'Invalid recommendation ID.',
      400,
      'INVALID_RECOMMENDATION_ID',
    );
}
