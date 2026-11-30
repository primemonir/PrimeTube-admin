import { createHash } from 'node:crypto';

const boundedLimit = (value, fallback, min, max) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(min, Math.min(max, Math.floor(parsed))) : fallback;
};

export async function reserveAiUsageQuota({ uid, db, FieldValue, now = new Date(), perAdminLimit = 20, globalLimit = 100 }) {
  if (typeof uid !== 'string' || !uid || !db?.collection || !db?.runTransaction || !FieldValue?.serverTimestamp) {
    throw new TypeError('AI quota reservation requires a valid administrator and database');
  }
  const day = now.toISOString().slice(0, 10);
  const key = createHash('sha256').update(uid).digest('hex').slice(0, 32);
  const ref = db.collection('aiUsageDaily').doc(`${key}_${day}`);
  const globalRef = db.collection('aiUsageDaily').doc(`global_${day}`);
  const userLimit = boundedLimit(perAdminLimit, 20, 5, 100);
  const totalLimit = boundedLimit(globalLimit, 100, 20, 500);
  return db.runTransaction(async tx => {
    const [snap, globalSnap] = await Promise.all([tx.get(ref), tx.get(globalRef)]);
    const count = Number(snap.data()?.count || 0);
    const globalCount = Number(globalSnap.data()?.count || 0);
    if (!Number.isSafeInteger(count) || count < 0 || !Number.isSafeInteger(globalCount) || globalCount < 0) {
      throw new Error('AI usage quota state is invalid');
    }
    if (count >= userLimit || globalCount >= totalLimit) {
      return { allowed: false, remaining: Math.max(0, userLimit - count), globalLimitReached: globalCount >= totalLimit };
    }
    const expiresAt = new Date(now.getTime() + 45 * 86400000);
    tx.set(ref, { uidHash: key, day, count: count + 1, expiresAt, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    tx.set(globalRef, { scope: 'global', day, count: globalCount + 1, expiresAt, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return { allowed: true, remaining: userLimit - count - 1, globalRemaining: totalLimit - globalCount - 1 };
  });
}

export function aiQuotaLimits(env = process.env) {
  return {
    perAdminLimit: boundedLimit(env.AI_MAX_DAILY_REQUESTS, 20, 5, 100),
    globalLimit: boundedLimit(env.AI_MAX_GLOBAL_DAILY_REQUESTS, 100, 20, 500),
  };
}
