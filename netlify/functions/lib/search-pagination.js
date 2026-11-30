const UID_RE = /^[A-Za-z0-9:_-]{1,128}$/;
export function encodeSearchCursor(value, uid, timestamp = null) {
  if (typeof value !== 'string' || value.length > 300 || !UID_RE.test(uid || '') || (timestamp !== null && (!Number.isSafeInteger(timestamp) || timestamp < 0))) return null;
  return Buffer.from(JSON.stringify({ value, uid, timestamp }), 'utf8').toString('base64url');
}
export function decodeSearchCursor(raw) {
  if (typeof raw !== 'string' || raw.length > 768 || !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try { const data = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); return typeof data.value === 'string' && data.value.length <= 300 && UID_RE.test(data.uid || '') && (data.timestamp === undefined || data.timestamp === null || (Number.isSafeInteger(data.timestamp) && data.timestamp >= 0)) ? data : null; } catch { return null; }
}
