import { z } from 'zod';
import { PROVIDERS, SOURCES, hasControlCharacters } from '../utils/billing.js';
import { AppError } from '../utils/app-error.js';

const text = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .refine(
    (value) => !hasControlCharacters(value),
    'Control characters are not allowed.',
  );
export const accountSchema = z
  .object({
    accountName: text,
    provider: z.enum(PROVIDERS),
    sourceType: z.enum(SOURCES),
  })
  .strict();
export const accountPatchSchema = z.object({ accountName: text }).strict();
export const templateQuerySchema = z
  .object({
    provider: z.enum(PROVIDERS).default('AWS'),
    sample: z.enum(['true', 'false']).default('false'),
  })
  .strict();
export const objectId = z
  .string()
  .regex(/^[0-9a-fA-F]{24}$/, 'Use a valid account ID.');
export const uploadSchema = z
  .object({
    cloudAccountId: objectId,
    filename: z.string().min(1).max(200),
    contentType: z.string().max(100).optional(),
    csvText: z.string(),
  })
  .strict();
const pagination = {
  page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
};
const filters = {
  provider: z.enum(PROVIDERS).optional(),
  sourceType: z.enum(SOURCES).optional(),
};
export const accountQuerySchema = z
  .object({
    ...pagination,
    ...filters,
    status: z
      .enum(['READY', 'SYNCING', 'ERROR', 'ARCHIVED', 'ALL'])
      .default('ALL'),
    search: z.string().trim().max(80).default(''),
  })
  .strict();
export const logQuerySchema = z
  .object({
    ...pagination,
    ...filters,
    cloudAccountId: objectId.optional(),
    status: z.enum(['RUNNING', 'SUCCEEDED', 'FAILED']).optional(),
  })
  .strict();
export const recordsQuerySchema = z
  .object({
    ...pagination,
    ...filters,
    cloudAccountId: objectId.optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    service: z.string().max(120).optional(),
    region: z.string().max(64).optional(),
    search: z.string().max(80).optional(),
  })
  .strict();

export function readQuery(schema, req) {
  const parsed = schema.safeParse(req.query);
  if (!parsed.success)
    throw new AppError(
      'Invalid query filters or pagination.',
      400,
      'INVALID_QUERY',
    );
  return parsed.data;
}
