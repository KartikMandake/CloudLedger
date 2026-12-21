import { z } from 'zod';
import {
  PROVIDERS,
  MAX_COST_MINOR,
  hasControlCharacters,
} from '../utils/billing.js';
import { objectId, readQuery } from './billing.validator.js';
import {
  BUDGET_STATUSES,
  DEFAULT_THRESHOLDS_BPS,
  isValidMonthKey,
} from '../utils/budget.js';
import { AppError } from '../utils/app-error.js';

const cleanText = (min, max) =>
  z
    .string()
    .trim()
    .min(min)
    .max(max)
    .refine(
      (value) => !hasControlCharacters(value),
      'Control characters are not allowed.',
    );

const optionalDimension = (max) => cleanText(1, max).nullable().optional();

export const scopeSchema = z
  .object({
    provider: z.enum(PROVIDERS).nullable().optional(),
    cloudAccountId: objectId.nullable().optional(),
    service: optionalDimension(120),
    region: optionalDimension(64),
    project: optionalDimension(80),
    team: optionalDimension(80),
    environment: optionalDimension(80),
    projectMissing: z.boolean().optional(),
    teamMissing: z.boolean().optional(),
    environmentMissing: z.boolean().optional(),
  })
  .strict()
  .superRefine((scope, ctx) => {
    for (const tag of ['project', 'team', 'environment']) {
      if (scope[tag] && scope[`${tag}Missing`]) {
        ctx.addIssue({
          code: 'custom',
          path: [tag],
          message: `Specify either ${tag} value or ${tag}Missing, not both.`,
        });
      }
    }
  });

export const thresholdsSchema = z
  .array(z.number().int().min(1).max(100000))
  .min(1)
  .max(10)
  .refine(
    (values) => new Set(values).size === values.length,
    'Thresholds must be unique percentage values.',
  )
  .transform((values) => [...values].sort((a, b) => a - b));

export const monthKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}$/, 'Use YYYY-MM UTC month format.')
  .refine(
    isValidMonthKey,
    'Month must be a valid UTC calendar month (2000-01+).',
  );

export const budgetCreateSchema = z
  .object({
    name: cleanText(2, 80),
    description: z
      .string()
      .trim()
      .max(280)
      .refine(
        (value) => !hasControlCharacters(value),
        'Control characters are not allowed.',
      )
      .optional()
      .default(''),
    amountMinor: z
      .number()
      .int()
      .min(1)
      .max(MAX_COST_MINOR)
      .refine(Number.isSafeInteger, 'Budget amount exceeds safe range.'),
    currency: z.enum(['USD']).default('USD'),
    periodType: z.enum(['monthly']).default('monthly'),
    scope: scopeSchema.default({}),
    thresholdsBps: thresholdsSchema.default(DEFAULT_THRESHOLDS_BPS),
    startMonth: monthKeySchema.optional(),
  })
  .strict();

export const budgetPatchSchema = z
  .object({
    name: cleanText(2, 80).optional(),
    description: z
      .string()
      .trim()
      .max(280)
      .refine(
        (value) => !hasControlCharacters(value),
        'Control characters are not allowed.',
      )
      .optional(),
    amountMinor: z
      .number()
      .int()
      .min(1)
      .max(MAX_COST_MINOR)
      .refine(Number.isSafeInteger, 'Budget amount exceeds safe range.')
      .optional(),
    scope: scopeSchema.optional(),
    thresholdsBps: thresholdsSchema.optional(),
    startMonth: monthKeySchema.optional(),
  })
  .strict()
  .refine(
    (value) => Object.keys(value).length > 0,
    'Provide at least one budget field to update.',
  );

export const budgetListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(25),
    search: z.string().trim().max(80).default(''),
    status: z.enum([...BUDGET_STATUSES, 'ALL']).default('ALL'),
    provider: z.enum(PROVIDERS).optional(),
    includeArchived: z.enum(['true', 'false']).default('false'),
  })
  .strict();

export const budgetHistoryQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(36).default(12),
  })
  .strict();

export const alertListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    budgetId: objectId.optional(),
    periodKey: monthKeySchema.optional(),
    readState: z.enum(['all', 'unread', 'read']).default('all'),
  })
  .strict();

export const readBudgetQuery = (schema, req) => readQuery(schema, req);

export function validateBudgetId(id) {
  if (!objectId.safeParse(id).success)
    throw new AppError('Invalid budget ID.', 400, 'INVALID_BUDGET_ID');
}

export function validateAlertId(id) {
  if (!objectId.safeParse(id).success)
    throw new AppError('Invalid alert ID.', 400, 'INVALID_ALERT_ID');
}
