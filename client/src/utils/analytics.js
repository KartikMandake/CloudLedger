import { usd } from './billing.js';

export const money = (value) =>
  value == null ? '—' : `${value < 0 ? '−' : ''}${usd(Math.abs(value))}`;
export const percent = (value) =>
  value == null
    ? 'Not comparable'
    : `${value > 0 ? '+' : ''}${(value / 100).toFixed(2)}%`;
export const dimensions = [
  'provider',
  'service',
  'region',
  'account',
  'project',
  'team',
  'environment',
];
export const colors = [
  '#087f70',
  '#526d78',
  '#77c8ab',
  '#aa7853',
  '#6585b0',
  '#8a7caa',
  '#85938c',
  '#bdccbf',
];
const providerColors = new Map([
  ['AWS', '#aa7853'],
  ['AZURE', '#537faf'],
  ['GCP', '#087f70'],
]);
export const providerColor = (label, index) =>
  providerColors.get(label) || colors[index % colors.length];
