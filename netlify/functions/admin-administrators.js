import { requireAdmin, response, db, adminAuth } from './lib/firebase-admin.js';

const VALID_ROLES = ['super_admin', 'admin', 'operator', 'support', 'viewer'];

function parseUidList(raw) {
  return String(raw || '').split(/[\s,]+/).map(value => value.trim()).filter(Boolean);
}

// Administrator directory merged from BOTH sources of truth:
//   1. the Firestore `admins` collection (roles / active flags), and
//   2. the ADMIN_UID_ALLOWLIST environment variable (bootstrap access).
// Identity fields (displayName, email, photoURL, lastSignInTime) come from
// Firebase Auth. Read-only and bounded; requires the admins:read permission.
export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'admins:read');
    if (auth.error) return auth.error;
    const limit = Math.min(Math.max(Number(event.queryStringParameters?.limit) || 50, 1), 100);

    const byUid = new Map();
    const snap = await db.collection('admins').orderBy('createdAt', 'desc').limit(limit).get();
    for (const doc of snap.docs) {
      const data = doc.data() || {};
      byUid.set(doc.id, {
        uid: doc.id,
        role: VALID_ROLES.includes(data.role) ? data.role : null,
        status: data.active === false ? 'disabled' : data.active === true ? 'active' : 'unverified',
        source: 'firestore',
        createdAt: data.createdAt?.toDate?.().toISOString() || null,
        updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
      });
    }
    for (const uid of parseUidList(process.env.ADMIN_UID_ALLOWLIST)) {
      if (!byUid.has(uid)) {
        byUid.set(uid, { uid, role: null, status: 'active', source: 'allowlist', createdAt: null, updatedAt: null });
      } else {
        byUid.get(uid).source = 'firestore+allowlist';
      }
    }

    const uids = [...byUid.keys()].slice(0, limit);
    try {
      const result = await adminAuth.getUsers(uids.map(uid => ({ uid })));
      for (const user of result.users) {
        const record = byUid.get(user.uid);
        if (!record) continue;
        record.displayName = user.displayName || null;
        record.email = user.email || null;
        record.photoURL = user.photoURL || null;
        record.lastSignInTime = user.metadata?.lastSignInTime || null;
        if (!record.role && VALID_ROLES.includes(user.customClaims?.role)) record.role = user.customClaims.role;
      }
    } catch { /* identity enrichment is best-effort; directory still returns */ }

    const administrators = uids.map(uid => byUid.get(uid));
    return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, body: JSON.stringify({ administrators, count: administrators.length, source: 'admins+allowlist' }) };
  } catch {
    return response(500, 'Unable to load administrator directory');
  }
}
