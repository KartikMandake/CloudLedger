import { z } from 'zod';
import { PROVIDERS, hasControlCharacters } from '../utils/billing.js';
import { objectId, readQuery } from './billing.validator.js';
import { ANOMALY_SEVERITIES, ANOMALY_STATUSES } from '../utils/anomaly.js';
import { isValidUtcDateKey } from '../utils/analytics-dates.js';
import { AppError } from '../utils/app-error.js';

const dateKey = z
  .string()
  .refine(isValidUtcDateKey, 'Use a valid UTC calendar date (YYYY-MM-DD).');

export const anomalyListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).max(1000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    from: dateKey.optional(),
    to: dateKey.optional(),
    provider: z.enum(PROVIDERS).optional(),
    cloudAccountId: objectId.optional(),
    service: z.string().trim().min(1).max(120).optional(),
    severity: z.enum(ANOMALY_SEVERITIES).optional(),
    status: z.enum(ANOMALY_STATUSES).optional(),
    validOnly: z.enum(['true', 'false']).default('false'),
    search: z.string().trim().max(80).default(''),
    sortBy: z
      .enum(['date', 'excess', 'actual', 'severity', 'detectedAt'])
      .default('date'),
    order: z.enum(['asc', 'desc']).default('desc'),
  })
  .strict();

export const anomalySummaryQuerySchema = z
  .object({
    from: dateKey.optional(),
    to: dateKey.optional(),
    provider: z.enum(PROVIDERS).optional(),
    cloudAccountId: objectId.optional(),
    service: z.string().trim().min(1).max(120).optional(),
    validOnly: z.enum(['true', 'false']).default('true'),
  })
  .strict();

export const anomalyStatusSchema = z
  .object({
    status: z.enum(ANOMALY_STATUSES),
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

export const anomalyEvaluateSchema = z
  .object({
    from: dateKey.optional(),
    to: dateKey.optional(),
    cloudAccountId: objectId.optional(),
    lookbackDays: z.coerce.number().int().min(14).max(60).optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if ((val.from && !val.to) || (!val.from && val.to)) {
      ctx.addIssue({
        code: 'custom',
        message: 'Provide both from and to dates, or omit both.',
      });
    }
    if (val.from && val.to && val.from > val.to) {
      ctx.addIssue({
        code: 'custom',
        message: 'Start date must not be after end date.',
      });
    }
  });

export const readAnomalyQuery = (schema, req) => readQuery(schema, req);

export function validateAnomalyId(id) {
  if (!objectId.safeParse(id).success)
    throw new AppError('Invalid anomaly ID.', 400, 'INVALID_ANOMALY_ID');
}
