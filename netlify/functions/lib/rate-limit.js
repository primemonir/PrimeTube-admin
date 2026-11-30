import { createHash } from 'node:crypto';

/**
 * Fixed-window rate limiter backed by one Firestore document per (scope, identity).
 * Pure decision logic is exported separately so it can be tested without Firestore.
 * Documents carry `expireAt`; configure a Firestore TTL policy on `rateLimits.expireAt`
 * to clean them up automatically (see docs/ENVIRONMENT-AND-SETUP.md).
 */
export function nextWindowState(current, nowMs, limit, windowMs) {
  const startedAt = Number.isFinite(current?.windowStart) ? current.windowStart : 0;
  const expired = !startedAt || nowMs - startedAt >= windowMs || nowMs < startedAt;
  const windowStart = expired ? nowMs : startedAt;
  const count = (expired ? 0 : Number(current?.count) || 0) + 1;
  const allowed = count <= limit;
  return {
    allowed,
    windowStart,
    count,
    retryAfterSeconds: allowed ? 0 : Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000)),
  };
}

export function rateLimitDocId(scope, identity) {
  const digest = createHash('sha256').update(`${scope}\n${identity}`).digest('hex').slice(0, 40);
  return `${String(scope).replace(/[^a-z0-9-]/gi, '').slice(0, 24)}_${digest}`;
}

/**
 * @returns {{allowed:boolean, retryAfterSeconds:number, degraded?:boolean}}
 * On storage failure the limiter fails OPEN (degraded:true) so an infrastructure
 * hiccup cannot lock every device or administrator out; authentication still applies.
 */
export async function enforceRateLimit(database, { scope, identity, limit, windowSeconds, now = Date.now() }) {
  if (!database || !scope || !identity || !(limit > 0) || !(windowSeconds > 0)) return { allowed: true, retryAfterSeconds: 0, degraded: true };
  const windowMs = windowSeconds * 1000;
  const ref = database.collection('rateLimits').doc(rateLimitDocId(scope, identity));
  try {
    return await database.runTransaction(async tx => {
      const snap = await tx.get(ref);
      const state = nextWindowState(snap.exists ? snap.data() : null, now, limit, windowMs);
      tx.set(ref, { scope, windowStart: state.windowStart, count: state.count, expireAt: new Date(state.windowStart + windowMs * 2) });
      return { allowed: state.allowed, retryAfterSeconds: state.retryAfterSeconds };
    });
  } catch {
    return { allowed: true, retryAfterSeconds: 0, degraded: true };
  }
}
