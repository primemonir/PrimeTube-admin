import { createHash } from 'node:crypto';

export function isUidInRolloutBucket(uid, releaseId, rolloutPercent) {
  const pct = Number(rolloutPercent || 0);
  if (pct <= 0) return false;
  if (pct >= 100) return true;
  const digest = createHash('sha256').update(`${uid}:${releaseId}`).digest();
  const bucket = digest.readUInt32BE(0) % 100;
  return bucket < pct;
}
