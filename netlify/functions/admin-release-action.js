import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';

const ALLOWED_ROLLOUTS = [0, 10, 25, 50, 100];
const SHA256_RE = /^[a-f0-9]{64}$/i;

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (event.httpMethod !== 'PATCH' && event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'releases:write');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 16 * 1024);
    if (parsed.error) return response(400, parsed.error);

    const { id, action, rolloutPercent, forceUpdate, releaseNotes, sha256, signingCertificateSha256 } = parsed.value;
    if (typeof id !== 'string' || !/^[a-f0-9]{16,64}$/i.test(id)) {
      return response(400, 'A valid release ID is required');
    }
    if (!['verify_hashes', 'update_rollout', 'toggle_force_update', 'rollback_release'].includes(action)) {
      return response(400, 'Unsupported release action');
    }

    const releaseRef = db.collection('appReleases').doc(id);
    const activeReleaseRef = db.collection('appReleaseState').doc('current');
    const auditRef = db.collection('auditLogs').doc();

    const outcome = await db.runTransaction(async tx => {
      const snap = await tx.get(releaseRef);
      if (!snap.exists) return { notFound: true };
      const data = snap.data();

      if (action === 'verify_hashes') {
        if (!SHA256_RE.test(String(sha256 || data.sha256 || '')) || !SHA256_RE.test(String(signingCertificateSha256 || data.signingCertificateSha256 || ''))) {
          return { invalidHash: true };
        }
        const verifiedStatus = 'verified_ready_for_rollout';
        tx.update(releaseRef, {
          status: verifiedStatus,
          hashesVerifiedAt: FieldValue.serverTimestamp(),
          hashesVerifiedBy: auth.admin.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.create(auditRef, {
          actorUid: auth.admin.uid,
          action: 'release.hashes_verified',
          target: id,
          outcome: 'success',
          metadata: { versionName: data.versionName, sha256: data.sha256 },
          createdAt: FieldValue.serverTimestamp(),
        });
        return { updated: true, status: verifiedStatus };
      }

      if (action === 'update_rollout') {
        const pct = Number(rolloutPercent);
        if (!ALLOWED_ROLLOUTS.includes(pct)) return { invalidRollout: true };
        if (data.status === 'draft_pending_verification' && pct > 0) {
          return { unverified: true };
        }
        const nextStatus = pct === 0 ? 'paused' : pct === 100 ? 'active_full_rollout' : 'staged_rollout';
        tx.update(releaseRef, {
          rolloutPercent: pct,
          status: nextStatus,
          ...(typeof releaseNotes === 'string' ? { releaseNotes: releaseNotes.slice(0, 1000) } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
        if (pct > 0) {
          tx.set(activeReleaseRef, {
            releaseId: id,
            versionName: data.versionName,
            packageId: data.packageId,
            sha256: data.sha256,
            signingCertificateSha256: data.signingCertificateSha256,
            downloadUrl: data.downloadUrl,
            rolloutPercent: pct,
            forceUpdate: Boolean(data.forceUpdate),
            status: nextStatus,
            updatedAt: FieldValue.serverTimestamp(),
          }, { merge: true });
        }
        tx.create(auditRef, {
          actorUid: auth.admin.uid,
          action: 'release.rollout_updated',
          target: id,
          outcome: 'success',
          metadata: { versionName: data.versionName, rolloutPercent: pct, status: nextStatus },
          createdAt: FieldValue.serverTimestamp(),
        });
        return { updated: true, status: nextStatus, rolloutPercent: pct };
      }

      if (action === 'toggle_force_update') {
        const force = Boolean(forceUpdate);
        tx.update(releaseRef, { forceUpdate: force, updatedAt: FieldValue.serverTimestamp() });
        tx.set(activeReleaseRef, { forceUpdate: force, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        tx.create(auditRef, {
          actorUid: auth.admin.uid,
          action: 'release.force_update_toggled',
          target: id,
          outcome: 'success',
          metadata: { versionName: data.versionName, forceUpdate: force },
          createdAt: FieldValue.serverTimestamp(),
        });
        return { updated: true, forceUpdate: force };
      }

      if (action === 'rollback_release') {
        tx.update(releaseRef, {
          status: 'rolled_back',
          rolloutPercent: 0,
          forceUpdate: false,
          rolledBackAt: FieldValue.serverTimestamp(),
          rolledBackBy: auth.admin.uid,
          updatedAt: FieldValue.serverTimestamp(),
        });
        tx.set(activeReleaseRef, {
          rolledBackReleaseId: id,
          rolledBackVersion: data.versionName,
          rolloutPercent: 0,
          forceUpdate: false,
          status: 'rolled_back',
          updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
        tx.create(auditRef, {
          actorUid: auth.admin.uid,
          action: 'release.rolled_back',
          target: id,
          outcome: 'success',
          metadata: { versionName: data.versionName },
          createdAt: FieldValue.serverTimestamp(),
        });
        return { updated: true, status: 'rolled_back', rolloutPercent: 0 };
      }
      return { updated: false };
    });

    if (outcome.notFound) return response(404, 'Release record not found');
    if (outcome.invalidHash) return response(400, 'Valid 64-character APK SHA-256 and signing certificate SHA-256 are required');
    if (outcome.invalidRollout) return response(400, 'Staged rollout must be 0, 10, 25, 50, or 100');
    if (outcome.unverified) return response(409, 'Verify APK and certificate SHA-256 before starting a staged rollout');
    return json(200, outcome);
  } catch {
    return response(500, 'Unable to update release state');
  }
}
