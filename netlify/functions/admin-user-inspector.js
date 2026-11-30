import { adminAuth, db, requireAdmin, response, audit } from './lib/firebase-admin.js';
import { safeUid } from './lib/android-ingest-validation.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

function iso(value) {
  return value?.toDate?.()?.toISOString?.() || (typeof value === 'string' ? value : null);
}

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'users:read');
    if (auth.error) return auth.error;
    const uid = String(event.queryStringParameters?.uid || '').trim();
    if (!safeUid(uid)) return response(400, 'A valid Firebase UID is required');

    const [userDoc, presenceDoc, authRecord, devicesSnap, ticketsSnap, crashesSnap, auditsSnap] = await Promise.all([
      db.collection('users').doc(uid).get(),
      db.collection('userPresence').doc(uid).get(),
      adminAuth.getUser(uid).catch(() => null),
      db.collection('devices').where('uid', '==', uid).limit(20).get(),
      db.collection('supportTickets').where('uid', '==', uid).limit(20).get(),
      db.collection('crashReports').where('uid', '==', uid).limit(20).get(),
      db.collection('auditLogs').where('target', '==', uid).limit(25).get(),
    ]);

    const userData = userDoc.exists ? userDoc.data() : {};
    const presenceData = presenceDoc.exists ? presenceDoc.data() : {};
    const onlineUntilMs = (presenceData.onlineUntil?.toDate?.() || userData.onlineUntil?.toDate?.() || null)?.getTime?.() || 0;

    const profile = {
      uid,
      displayName: userData.displayName || authRecord?.displayName || null,
      email: userData.email || authRecord?.email || null,
      status: authRecord?.disabled ? 'disabled' : (userData.status || 'active'),
      appRole: userData.appRole || 'user',
      appVersion: userData.appVersion || presenceData.appVersion || null,
      online: onlineUntilMs > Date.now(),
      sessionEpoch: Number(userData.sessionEpoch || 0),
      createdAt: iso(userData.createdAt) || authRecord?.metadata?.creationTime || null,
      lastSeenAt: iso(presenceData.lastSeenAt || userData.lastSeenAt) || authRecord?.metadata?.lastSignInTime || null,
    };

    const devices = devicesSnap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        platform: data.platform || 'android',
        appVersion: data.appVersion || null,
        pushPermission: data.pushPermission || 'unknown',
        lastSeenAt: iso(data.lastSeenAt),
      };
    });

    const tickets = ticketsSnap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        subject: data.subject || 'Support ticket',
        status: data.status || 'open',
        priority: data.priority || 'normal',
        createdAt: iso(data.createdAt),
      };
    });

    const crashes = crashesSnap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        type: data.type || 'crash',
        summary: data.summary || 'Crash report',
        appVersion: data.appVersion || null,
        status: data.status || 'new',
        createdAt: iso(data.createdAt),
      };
    });

    const auditLogs = auditsSnap.docs.map(d => {
      const data = d.data();
      return {
        id: d.id,
        actorUid: data.actorUid || '—',
        action: data.action || '—',
        outcome: data.outcome || 'success',
        createdAt: iso(data.createdAt),
      };
    });

    await audit({ actorUid: auth.admin.uid, action: 'user.inspector_viewed', target: uid, outcome: 'success' });
    return json(200, { profile, devices, tickets, crashes, auditLogs });
  } catch {
    return response(500, 'Unable to load user inspector details');
  }
}
