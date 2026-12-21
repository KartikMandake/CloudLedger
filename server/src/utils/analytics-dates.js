import { AppError } from './app-error.js';
import { billingDate, utcToday } from './billing.js';

export const DAY_MS = 86400000;
export function isValidUtcDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) &&
    date.toISOString().slice(0, 10) === value &&
    value >= '2000-01-01'
  );
}
export const addDays = (date, days) => new Date(date.getTime() + days * DAY_MS);
export const monthStart = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
export const nextMonth = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1));
export const previousMonth = (date) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() - 1, 1));
export function daysBetween(start, end) {
  return Math.floor((end - start) / DAY_MS) + 1;
}
export function enumerateDays(start, end) {
  return Array.from(
    { length: Math.max(0, daysBetween(start, end)) },
    (_, index) => utcToday(addDays(start, index)),
  );
}
export function resolveRange(query, now = new Date()) {
  const today = new Date(`${utcToday(now)}T00:00:00.000Z`);
  let from,
    to = today;
  const preset = query.preset || 'last30';
  if (preset === 'custom') {
    try {
      from = billingDate(query.from, utcToday(today));
      to = billingDate(query.to, utcToday(today));
    } catch {
      throw new AppError(
        'Choose valid UTC start/end dates from 2000-01-01 through today.',
        400,
        'INVALID_DATE_RANGE',
      );
    }
  } else if (preset === 'currentMonth') from = monthStart(today);
  else if (preset === 'previousMonth') {
    from = previousMonth(today);
    to = addDays(monthStart(today), -1);
  } else
    from = addDays(today, 1 - { last7: 7, last30: 30, last90: 90 }[preset]);
  const days = daysBetween(from, to);
  if (days < 1 || days > 366)
    throw new AppError(
      'Select an inclusive UTC range of 1–366 days.',
      400,
      'INVALID_DATE_RANGE',
    );
  return {
    preset,
    from,
    to,
    days,
    previousFrom: addDays(from, -days),
    previousTo: addDays(from, -1),
    today,
  };
}
export function bucketStart(date, granularity) {
  if (granularity === 'monthly') return monthStart(date);
  if (granularity === 'weekly')
    return addDays(date, -((date.getUTCDay() + 6) % 7));
  return date;
}
