import { AppError } from './app-error.js';
import { createHash } from 'node:crypto';

export const PROVIDERS = ['AWS', 'AZURE', 'GCP'];
export const SOURCES = ['DEMO', 'CSV'];
export const MAX_COST_MINOR = 999999999999;
export const utcToday = (now = new Date()) => now.toISOString().slice(0, 10);
export const hasControlCharacters = (value) =>
  [...value].some(
    (character) =>
      character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
  );

export function parseMoney(value) {
  if (
    typeof value !== 'string' ||
    !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(value.trim())
  ) {
    throw new Error(
      'Use a non-negative decimal amount with at most 2 decimal places and 10 whole digits.',
    );
  }
  const [whole, fraction = ''] = value.trim().split('.');
  return Number(BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0')));
}

export function billingDate(value, today = utcToday()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new Error('Use a UTC date in YYYY-MM-DD format.');
  const date = new Date(`${value}T00:00:00.000Z`);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== value ||
    value < '2000-01-01' ||
    value > today
  )
    throw new Error(
      'Date must be a valid UTC day from 2000-01-01 through today.',
    );
  return date;
}

export function sourceIdentity(record) {
  const identity = JSON.stringify([
    utcToday(record.date),
    record.service,
    record.region,
    record.resourceId || '',
    record.tags.project || '',
    record.tags.environment || '',
    record.tags.team || '',
  ]);
  return createHash('sha256').update(identity).digest('hex');
}

export function safeTotal(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new AppError(
      'The billing total exceeds the supported range.',
      422,
      'AMOUNT_OVERFLOW',
    );
  return value;
}

export function safeCsvCell(value) {
  let text = String(value ?? '');
  const first = [...text].find(
    (character) =>
      character.charCodeAt(0) > 32 &&
      character.charCodeAt(0) !== 127 &&
      !/\s/.test(character),
  );
  if (first && '=+-@'.includes(first)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
