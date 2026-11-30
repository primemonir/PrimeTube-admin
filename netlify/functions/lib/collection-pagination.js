const MAX_CURSOR_LENGTH = 768;
const ID_RE = /^[A-Za-z0-9_-]{1,150}$/;

export function encodeCollectionCursor({ timestamp, id }) {
  if (!Number.isSafeInteger(timestamp) || timestamp < 0 || !ID_RE.test(id || '')) return null;
  return Buffer.from(JSON.stringify({ timestamp, id }), 'utf8').toString('base64url');
}

export function decodeCollectionCursor(value) {
  if (typeof value !== 'string' || value.length > MAX_CURSOR_LENGTH || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'));
    if (!Number.isSafeInteger(parsed.timestamp) || parsed.timestamp < 0 || !ID_RE.test(parsed.id || '')) return null;
    return parsed;
  } catch { return null; }
}

