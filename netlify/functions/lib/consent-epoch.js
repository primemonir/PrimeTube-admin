/** Compare monotonic decimal consent epochs. Legacy non-decimal epochs fail closed against new epochs. */
export function compareConsentEpoch(incoming, current) {
  if (typeof incoming !== 'string' || !/^\d{1,20}$/.test(incoming)) return incoming === current ? 0 : -1;
  if (typeof current !== 'string' || !/^\d{1,20}$/.test(current)) return 1;
  const a = BigInt(incoming);
  const b = BigInt(current);
  return a < b ? -1 : a > b ? 1 : 0;
}
