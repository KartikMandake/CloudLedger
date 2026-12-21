import { AppError } from './app-error.js';

export function safeInteger(value) {
  if (!Number.isSafeInteger(value))
    throw new AppError(
      'Analytics amount exceeds the supported integer range.',
      422,
      'AMOUNT_OVERFLOW',
    );
  return value;
}
export function sumMinor(values) {
  return safeInteger(
    Number(values.reduce((sum, value) => sum + BigInt(safeInteger(value)), 0n)),
  );
}
export function divideRounded(numerator, denominator) {
  if (!Number.isSafeInteger(denominator) || denominator <= 0) return null;
  const value = BigInt(safeInteger(numerator));
  const sign = value < 0n ? -1n : 1n;
  const absolute = value * sign;
  return safeInteger(
    Number(
      sign *
        ((absolute + BigInt(Math.floor(denominator / 2))) /
          BigInt(denominator)),
    ),
  );
}
export function percentageBps(amount, total) {
  if (total === null || total <= 0 || amount === null) return null;
  const sign = amount < 0 ? -1n : 1n;
  const value = BigInt(safeInteger(amount)) * sign * 10000n;
  return safeInteger(
    Number(
      sign *
        ((value + BigInt(Math.floor(total / 2))) / BigInt(safeInteger(total))),
    ),
  );
}
export function decimalUsd(minor) {
  const value = BigInt(safeInteger(minor));
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? '-' : ''}${absolute / 100n}.${String(absolute % 100n).padStart(2, '0')}`;
}
