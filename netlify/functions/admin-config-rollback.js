import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { parseJsonBody } from './lib/request-validation.js';
import { hashConfig } from './lib/canonical-json.js';

const json = (statusCode, payload) => ({
  statusCode,
  headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  body: JSON.stringify(payload),
});

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'config:write');
    if (auth.error) return auth.error;
    const parsed = parseJsonBody(event, 16 * 1024);
    if (parsed.error) return response(400, parsed.error);
    const { targetVersionId, requestId } = parsed.value;
    if (typeof targetVersionId !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(targetVersionId)) return response(400, 'A valid targetVersionId is required for rollback');
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) return response(400, 'A valid idempotency requestId is required');

    const targetRef = db.collection('remoteConfigVersions').doc(targetVersionId);
    const currentRef = db.collection('remoteConfig').doc('current');
    const draftRef = db.collection('remoteConfigDrafts').doc(requestId);
    const commandRef = db.collection('remoteCommands').doc(requestId);
    const outcome = await db.runTransaction(async tx => {
      const [targetSnap, currentSnap, draftSnap, commandSnap] = await Promise.all([
        tx.get(targetRef), tx.get(currentRef), tx.get(draftRef), tx.get(commandRef),
      ]);
      if (!targetSnap.exists) return { notFound: true };
      if (commandSnap.exists && commandSnap.data()?.status !== 'draft') return { conflict: true, status: commandSnap.data()?.status };
      const target = targetSnap.data();
      const currentVersion = currentSnap.exists ? Number(currentSnap.data().version || 0) : 0;
      const restoredVersion = Number(target.version || 0);
      const config = {
        ...(target.config || {}),
        maintenance: {
          ...(target.config?.maintenance || {}),
          ...(target.config?.maintenance?.enabled ? { expiresAt: Date.now() + 24 * 60 * 60 * 1000 } : {}),
        },
      };
      const configHash = hashConfig(config);
      if (draftSnap.exists && draftSnap.data()?.configHash === configHash) return { duplicate: true, config, currentVersion, restoredVersion };
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      tx.set(draftRef, {
        type: 'remote_config', status: 'draft', backendState: 'draft', androidState: null,
        requestId, config, configHash, isRollback: true,
        rolledBackFromVersion: currentVersion, restoredVersion,
        section: 'Rollback', createdBy: auth.admin.uid, updatedBy: auth.admin.uid,
        createdAt: draftSnap.exists ? draftSnap.data().createdAt : FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(), expiresAt,
      });
      if (commandSnap.exists) tx.update(commandRef, {
        status: 'draft', backendState: 'draft', androidState: null, configHash,
        isRollback: true, rolledBackFromVersion: currentVersion, restoredVersion,
        updatedBy: auth.admin.uid, expiresAt, updatedAt: FieldValue.serverTimestamp(),
      });
      else tx.create(commandRef, {
        type: 'remote_config', status: 'draft', backendState: 'draft', androidState: null,
        version: null, versionId: requestId, requestId, configHash,
        ackCount: 0, receivedCount: 0, appliedCount: 0, rejectedCount: 0,
        isRollback: true, rolledBackFromVersion: currentVersion, restoredVersion,
        createdBy: auth.admin.uid, createdAt: FieldValue.serverTimestamp(), expiresAt,
      });
      tx.create(db.collection('auditLogs').doc(), {
        actorUid: auth.admin.uid, action: 'config.rollback_draft_created', target: requestId,
        outcome: 'success', metadata: { fromVersion: currentVersion, restoredVersion, configHash },
        createdAt: FieldValue.serverTimestamp(),
      });
      return { drafted: true, config, currentVersion, restoredVersion };
    });
    if (outcome.notFound) return response(404, 'Target configuration version was not found');
    if (outcome.conflict) return response(409, `Rollback command is already ${outcome.status}`);
    return json(outcome.duplicate ? 200 : 201, {
      id: requestId, versionId: requestId, status: 'draft', backendState: 'draft',
      androidState: null, restoredVersion: outcome.restoredVersion,
      expectedVersion: outcome.currentVersion, config: outcome.config,
      duplicate: Boolean(outcome.duplicate),
      message: `Rollback draft created for version ${outcome.restoredVersion}. It is not published yet.`,
    });
  } catch {
    return response(500, 'Unable to create configuration rollback draft');
  }
}
