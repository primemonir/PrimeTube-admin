import { createHash } from 'node:crypto';
import { enforceRateLimit } from './rate-limit.js';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import {
  extractBearerToken,
  hasPermission,
  isAllowlistedAdminEmail,
  jsonResponse,
  normalizeAdminEmailAllowlist,
  normalizeAdminUidAllowlist,
  sanitizeAuditMetadata,
  validateServiceAccountShape,
} from './security-policy.js';
import { PERMISSIONS, ROLES } from './rbac-policy.js';
export { PERMISSIONS, ROLES } from './rbac-policy.js';

const EXPECTED_FIREBASE_PROJECT_ID = 'prime-tube-bd';

function serviceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (typeof raw !== 'string' || !raw) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not configured');
  if (raw.length > 32_768) throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON exceeds the allowed size');
  const configuredProjectId = process.env.FIREBASE_PROJECT_ID || EXPECTED_FIREBASE_PROJECT_ID;
  if (configuredProjectId !== EXPECTED_FIREBASE_PROJECT_ID) {
    throw new Error('FIREBASE_PROJECT_ID does not match the approved Prime Tube project');
  }
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON'); }
  return validateServiceAccountShape(parsed, EXPECTED_FIREBASE_PROJECT_ID);
}

const defaultApp = getApps().find(candidate => candidate.name === '[DEFAULT]');
if (defaultApp && defaultApp.options.projectId !== EXPECTED_FIREBASE_PROJECT_ID) {
  throw new Error('Existing Firebase Admin app is bound to an unapproved project');
}
export const app = defaultApp || initializeApp({
  credential: cert(serviceAccount()),
  projectId: EXPECTED_FIREBASE_PROJECT_ID,
});
export const adminAuth = getAuth(app);
export const db = getFirestore(app);
export { FieldValue };

export async function requireAdmin(event, requiredPermission = 'dashboard:read') {
  const token = extractBearerToken(event?.headers);
  if (!token) return { error: response(401, 'Authentication required') };

  let decoded;
  try { decoded = await adminAuth.verifyIdToken(token, true); }
  catch { return { error: response(401, 'Invalid or expired authentication token') }; }

  const uid = decoded?.uid;
  if (typeof uid !== 'string' || !/^[A-Za-z0-9:_-]{1,128}$/.test(uid)) {
    return { error: response(401, 'Invalid administrator identity') };
  }

  const allowlist = normalizeAdminUidAllowlist(process.env.ADMIN_UID_ALLOWLIST || '');
  let record = null;
  try {
    const snap = await db.collection('admins').doc(uid).get();
    record = snap.exists ? snap.data() : null;
  } catch {
    // Fail closed when the authoritative administrator record cannot be checked.
    return { error: response(503, 'Administrator authorization is temporarily unavailable') };
  }

  const emailAllowlist = normalizeAdminEmailAllowlist(process.env.ADMIN_EMAIL_ALLOWLIST || '');
  const isAllowlisted = allowlist.includes(uid) || isAllowlistedAdminEmail(decoded, emailAllowlist);
  if (!isAllowlisted && !record?.active) return { error: response(403, 'Administrator is not allowlisted') };
  if (record?.active === false) return { error: response(403, 'Administrator account is disabled') };

  const role = record?.role || (isAllowlisted ? 'super_admin' : null);
  if (!ROLES.includes(role)) return { error: response(403, 'Administrator role is invalid') };
  if (!hasPermission(role, requiredPermission, PERMISSIONS)) {
    return { error: response(403, 'Insufficient administrator permissions') };
  }

  const limited = await enforceRateLimit(db, { scope: 'admin-api', identity: uid, limit: 240, windowSeconds: 60 });
  if (!limited.allowed) {
    return { error: jsonResponse(429, { error: 'Too many requests' }, { 'Retry-After': String(limited.retryAfterSeconds) }) };
  }

  // Replay protection: mutations must carry a fresh, single-use nonce and a
  // timestamp inside a ±5 minute window. Nonces are stored hashed with an
  // expiresAt field so a Firestore TTL policy can delete them automatically.
  const method = String(event?.httpMethod || 'GET').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const headers = event?.headers || {};
    const nonce = String(headers['x-request-nonce'] || headers['X-Request-Nonce'] || '').trim();
    const timestamp = Number(headers['x-request-timestamp'] || headers['X-Request-Timestamp']);
    if (!/^[A-Za-z0-9-]{16,80}$/.test(nonce) || !Number.isFinite(timestamp)) {
      return { error: response(400, 'Missing or invalid request nonce') };
    }
    if (Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
      return { error: response(400, 'Request timestamp outside the allowed window') };
    }
    const nonceRef = db.collection('requestNonces').doc(createHash('sha256').update(nonce).digest('hex'));
    try {
      await nonceRef.create({ uid, createdAt: FieldValue.serverTimestamp(), expiresAt: new Date(Date.now() + 10 * 60 * 1000) });
    } catch (error) {
      if (error?.code === 6 || /already exists/i.test(String(error?.message || ''))) {
        return { error: response(409, 'Replayed request rejected') };
      }
      return { error: response(503, 'Replay protection is temporarily unavailable') };
    }
  }

  return {
    admin: {
      uid,
      role,
      permissions: PERMISSIONS[role],
      email: typeof decoded.email === 'string' ? decoded.email.slice(0, 254) : null,
      displayName: typeof decoded.name === 'string' ? decoded.name.slice(0, 100) : null,
    },
  };
}

export function response(statusCode, message, extra = {}) {
  return jsonResponse(statusCode, { error: String(message || 'Request failed').slice(0, 300), ...extra });
}

export async function audit({ actorUid, action, target = null, outcome = 'success', metadata = {} }) {
  const safeActor = typeof actorUid === 'string' ? actorUid.slice(0, 128) : 'unknown';
  const safeAction = typeof action === 'string' ? action.slice(0, 100) : 'unknown';
  const safeTarget = typeof target === 'string' ? target.slice(0, 128) : null;
  const safeOutcome = ['success', 'failed', 'denied', 'pending'].includes(outcome) ? outcome : 'unknown';
  const entry = {
    actorUid: safeActor,
    action: safeAction,
    target: safeTarget,
    outcome: safeOutcome,
    metadata: sanitizeAuditMetadata(metadata) || {},
  };
  // Tamper-evident chain (chainVersion 2): every entry stores the SHA-256 of
  // the previous v2 entry plus its own hash, chained atomically through the
  // auditChain/head document. Pre-v2 entries carry no chain fields and are
  // shown as "Legacy" — never as tampered. If the chain write fails, the
  // entry is still recorded (without chain fields) so auditing never blocks
  // the action it describes.
  try {
    const headRef = db.collection('auditChain').doc('head');
    const entryRef = db.collection('auditLogs').doc();
    await db.runTransaction(async (tx) => {
      const headSnap = await tx.get(headRef);
      const prevHash = headSnap.exists ? (headSnap.data().lastHash || 'GENESIS') : 'GENESIS';
      const chainedAt = new Date().toISOString();
      const entryHash = createHash('sha256')
        .update([prevHash, entry.actorUid, entry.action, entry.target || '', entry.outcome, JSON.stringify(entry.metadata), chainedAt].join('|'))
        .digest('hex');
      tx.set(entryRef, { ...entry, chainVersion: 2, prevHash, entryHash, chainedAt, createdAt: FieldValue.serverTimestamp() });
      tx.set(headRef, { lastHash: entryHash, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    });
  } catch {
    await db.collection('auditLogs').add({ ...entry, createdAt: FieldValue.serverTimestamp() });
  }
}
