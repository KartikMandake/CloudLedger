import { parse } from 'csv-parse/sync';
import { AppError } from '../../utils/app-error.js';
import {
  billingDate,
  parseMoney,
  sourceIdentity,
  hasControlCharacters,
} from '../../utils/billing.js';

export const CSV_MAX_BYTES = 256 * 1024;
export const CSV_MAX_ROWS = 1000;
export const CSV_COLUMNS = [
  'date',
  'provider',
  'service',
  'region',
  'resourceId',
  'cost',
  'currency',
  'project',
  'environment',
  'team',
];
const REQUIRED = ['date', 'provider', 'service', 'region', 'cost', 'currency'];

export function parseBillingCsv({ csvText, filename, contentType }, account) {
  if (
    !filename?.toLowerCase().endsWith('.csv') ||
    ![
      'text/csv',
      'application/csv',
      'application/vnd.ms-excel',
      'text/plain',
      '',
    ].includes(contentType || '')
  )
    throw new AppError(
      'Upload a UTF-8 .csv billing file.',
      400,
      'INVALID_FILE_TYPE',
    );
  if (
    typeof csvText !== 'string' ||
    Buffer.byteLength(csvText, 'utf8') > CSV_MAX_BYTES
  )
    throw new AppError(
      'CSV files must be at most 256 KiB.',
      413,
      'FILE_TOO_LARGE',
    );
  if (
    !csvText.trim() ||
    csvText.includes(String.fromCharCode(0)) ||
    Buffer.from(csvText, 'utf8').toString('utf8') !== csvText ||
    csvText.includes('\ufffd')
  )
    throw new AppError(
      'The file must contain valid UTF-8 CSV text.',
      400,
      'INVALID_CSV',
    );
  let lines;
  try {
    lines = parse(csvText, {
      bom: true,
      skip_empty_lines: true,
      trim: true,
      max_record_size: 8192,
      to: CSV_MAX_ROWS + 2,
    });
  } catch {
    throw new AppError(
      'Malformed CSV: check quoting and column counts.',
      400,
      'INVALID_CSV',
    );
  }
  const [columns, ...rows] = lines;
  if (
    !columns ||
    new Set(columns).size !== columns.length ||
    REQUIRED.some((column) => !columns.includes(column)) ||
    columns.some((column) => !CSV_COLUMNS.includes(column))
  )
    throw new AppError(
      `Use unique supported columns, including: ${REQUIRED.join(', ')}.`,
      400,
      'INVALID_COLUMNS',
    );
  if (!rows.length || rows.length > CSV_MAX_ROWS)
    throw new AppError(
      'Upload between 1 and 1000 data rows.',
      400,
      'ROW_LIMIT',
    );
  const records = [];
  const errors = [];
  const seen = new Map();
  let duplicatesInFile = 0;
  rows.forEach((values, index) => {
    const row = index + 2;
    const input = Object.fromEntries(
      columns.map((column, position) => [
        column,
        values[position]?.trim() || '',
      ]),
    );
    const rowErrors = [];
    const issue = (field, message) => rowErrors.push({ row, field, message });
    let date, costAmountMinor;
    try {
      date = billingDate(input.date);
    } catch (error) {
      issue('date', error.message);
    }
    try {
      costAmountMinor = parseMoney(input.cost);
    } catch (error) {
      issue('cost', error.message);
    }
    if (input.provider !== account.provider)
      issue(
        'provider',
        `Provider must be ${account.provider} for this account.`,
      );
    if (input.currency !== 'USD') issue('currency', 'Only USD is supported.');
    for (const [field, max, required] of [
      ['service', 120, true],
      ['region', 64, true],
      ['resourceId', 200, false],
      ['project', 80, false],
      ['environment', 80, false],
      ['team', 80, false],
    ]) {
      const value = input[field] || '';
      if (
        (required && !value) ||
        value.length > max ||
        hasControlCharacters(value)
      )
        issue(
          field,
          `Use ${required ? '1' : '0'}–${max} characters without control characters.`,
        );
    }
    if (rowErrors.length) {
      errors.push(...rowErrors);
      return;
    }
    const record = {
      date,
      costAmountMinor,
      currency: 'USD',
      sourceType: 'CSV',
      service: input.service,
      region: input.region,
      resourceId: input.resourceId || '',
      tags: {
        project: input.project || '',
        environment: input.environment || '',
        team: input.team || '',
      },
    };
    record.sourceKey = sourceIdentity(record);
    if (seen.has(record.sourceKey)) {
      if (seen.get(record.sourceKey) !== costAmountMinor)
        issue(
          'cost',
          'This file contains conflicting amounts for the same daily billing identity.',
        );
      else duplicatesInFile += 1;
    } else {
      seen.set(record.sourceKey, costAmountMinor);
      records.push({ ...record, row });
    }
    errors.push(...rowErrors);
  });
  return { records, errors, totalRows: rows.length, duplicatesInFile, columns };
}

export const csvAdapter = {
  sourceType: 'CSV',
  loadRecords: async (account, upload) => parseBillingCsv(upload, account),
};
