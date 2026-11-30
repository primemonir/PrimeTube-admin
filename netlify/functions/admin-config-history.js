import { requireAdmin, response, db } from './lib/firebase-admin.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (event.httpMethod !== 'GET') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'config:read');
    if (auth.error) return auth.error;
    const [currentSnap, versionsSnap] = await Promise.all([
      db.collection('remoteConfig').doc('current').get(),
      db.collection('remoteConfigVersions').orderBy('version', 'desc').limit(15).get(),
    ]);
    const current = currentSnap.exists ? currentSnap.data() : null;
    const versions = versionsSnap.docs.map(doc => {
      const d = doc.data();
      return {
        versionId: doc.id,
        version: Number(d.version || 0),
        status: d.status || 'unknown',
        configHash: d.configHash || null,
        config: d.config || null,
        createdBy: d.createdBy || null,
        createdAt: d.createdAt?.toDate?.()?.toISOString?.() || null,
        rolledBackFromVersion: d.rolledBackFromVersion || null,
      };
    });
    return json(200, {
      currentConfig: current?.config || null,
      currentVersion: Number(current?.version || 0),
      versions,
    });
  } catch {
    return response(500, 'Unable to load configuration version history');
  }
}
