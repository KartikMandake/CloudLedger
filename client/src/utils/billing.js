export function usd(minor = 0) {
  if (!Number.isSafeInteger(minor) || minor < 0) return 'Unavailable';
  const cents = BigInt(minor);
  return `$${new Intl.NumberFormat('en-US').format(cents / 100n)}.${String(cents % 100n).padStart(2, '0')}`;
}
export function utcTime(value) {
  if (!value) return 'Not synchronized';
  return new Date(value).toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}
export const providerOptions = [
  ['', 'All providers'],
  ['AWS', 'AWS'],
  ['AZURE', 'Azure'],
  ['GCP', 'GCP'],
];
export const sourceOptions = [
  ['', 'All sources'],
  ['DEMO', 'Demo'],
  ['CSV', 'CSV Import'],
];
