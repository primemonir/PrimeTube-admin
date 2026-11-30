import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { validateReleaseInput } from './lib/phase6-validation.js';

export async function handler(event) {
  try {
    if (!['GET', 'POST'].includes(event.httpMethod)) return response(405, 'Method not allowed');
    const auth = await requireAdmin(event, event.httpMethod === 'GET' ? 'releases:read' : 'releases:write');
    if (auth.error) return auth.error;
    if (event.httpMethod === 'GET') {
      const snap = await db.collection('appReleases').orderBy('createdAt', 'desc').limit(50).get();
      return { statusCode: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ releases: snap.docs.map(d => ({ id: d.id, ...d.data() })) }) };
    }

    const parsedBody = parseJsonBody(event, 16 * 1024);
    if (parsedBody.error) return response(400, parsedBody.error);
    const validated = validateReleaseInput(parsedBody.value);
    if (validated.error) return response(400, validated.error);
    const { releaseKey, ...release } = validated.value;
    // Deterministic document ID closes the concurrent duplicate-version race.
    const ref = db.collection('appReleases').doc(releaseKey);
    const auditRef = db.collection('auditLogs').doc();
    const legacyQuery = db.collection('appReleases')
      .where('packageId', '==', 'app.primetube')
      .where('versionName', '==', release.versionName).limit(1);
    const outcome = await db.runTransaction(async tx => {
      const [existing, legacyDuplicates] = await Promise.all([tx.get(ref), tx.get(legacyQuery)]);
      if (existing.exists || !legacyDuplicates.empty) return { duplicate: true };
      tx.create(ref, {
        ...release, status: 'draft_pending_verification',
        createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(),
      });
      tx.create(auditRef, {
        actorUid: auth.admin.uid, action: 'release.draft_registered', target: ref.id,
        outcome: 'success', metadata: { versionName: release.versionName, rolloutPercent: release.rolloutPercent }, createdAt: FieldValue.serverTimestamp(),
      });
      return { created: true };
    });
    if (outcome.duplicate) return response(409, 'A release with this version already exists');
    return { statusCode: 201, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body: JSON.stringify({ id: ref.id, status: 'draft_pending_verification', message: 'Metadata stored only. APK signature verification and distribution have not occurred.' }) };
  } catch {
    return response(500, 'Unable to register release draft');
  }
}
