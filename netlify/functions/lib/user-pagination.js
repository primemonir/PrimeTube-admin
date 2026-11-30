const UID_PATTERN = /^[A-Za-z0-9:_-]{1,128}$/;

export function decodeUserCursor(raw) {
  if (typeof raw !== 'string' || raw.length < 1 || raw.length > 512) return null;
  try {
    const value = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!value || !Number.isSafeInteger(value.lastSeenAt) || value.lastSeenAt < 0 || typeof value.uid !== 'string' || !UID_PATTERN.test(value.uid)) return null;
    return { lastSeenAt: value.lastSeenAt, uid: value.uid };
  } catch { return null; }
}

export function encodeUserCursor({ lastSeenAt, uid }) {
  if (!Number.isSafeInteger(lastSeenAt) || lastSeenAt < 0 || typeof uid !== 'string' || !UID_PATTERN.test(uid)) return null;
  return Buffer.from(JSON.stringify({ lastSeenAt, uid })).toString('base64url');
}
