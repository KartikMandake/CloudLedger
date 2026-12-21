import { z } from 'zod';
import { PROVIDERS, SOURCES } from '../utils/billing.js';
import { objectId, readQuery } from './billing.validator.js';

export const DIMENSIONS = [
  'provider',
  'service',
  'region',
  'account',
  'project',
  'team',
  'environment',
];
const filterText = (max) => z.string().trim().min(1).max(max).optional();
export const analyticsSchema = z
  .object({
    preset: z
      .enum([
        'last7',
        'last30',
        'last90',
        'currentMonth',
        'previousMonth',
        'custom',
      ])
      .default('last30'),
    from: filterText(10),
    to: filterText(10),
    provider: z.enum(PROVIDERS).optional(),
    cloudAccountId: objectId.optional(),
    sourceType: z.enum(SOURCES).optional(),
    excludeArchived: z.enum(['true', 'false']).default('false'),
    service: filterText(120),
    region: filterText(64),
    project: filterText(80),
    team: filterText(80),
    environment: filterText(80),
    projectMissing: z.enum(['true']).optional(),
    teamMissing: z.enum(['true']).optional(),
    environmentMissing: z.enum(['true']).optional(),
    granularity: z.enum(['daily', 'weekly', 'monthly']).default('daily'),
    groupBy: z.enum(DIMENSIONS).default('service'),
    trendGroupBy: z.enum(['provider', 'service']).default('provider'),
    topN: z.coerce.number().int().min(1).max(20).default(8),
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(25),
    sortBy: z.enum(['amount', 'name']).default('amount'),
    order: z.enum(['asc', 'desc']).default('desc'),
    kind: z.enum(['breakdown', 'records']).default('breakdown'),
  })
  .strict()
  .superRefine((value, context) => {
    if (
      value.preset === 'custom'
        ? !value.from || !value.to
        : value.from || value.to
    )
      context.addIssue({
        code: 'custom',
        message:
          'Custom ranges require both dates; presets do not accept dates.',
      });
    for (const tag of ['project', 'team', 'environment'])
      if (value[tag] && value[`${tag}Missing`])
        context.addIssue({
          code: 'custom',
          message: 'Select a tag value or missing tags, not both.',
        });
  });
export const readAnalyticsQuery = (req) => readQuery(analyticsSchema, req);
