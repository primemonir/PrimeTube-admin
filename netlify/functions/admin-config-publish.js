import { requireAdmin, response, db, FieldValue } from './lib/firebase-admin.js';
import { canTransitionRemoteCommand } from './lib/lifecycle-states.js';
import { hashConfig } from './lib/canonical-json.js';

const mandatoryTabs = ['Subscriptions', 'Library'];
const MAX_BODY_BYTES = 64 * 1024;

function validateConfig(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Configuration must be an object';
  let serialized;
  try { serialized = JSON.stringify(value); } catch { return 'Configuration must be valid JSON'; }
  if (Buffer.byteLength(serialized, 'utf8') > 48 * 1024) return 'Configuration exceeds the 48 KB limit';
  const nav = value.nav;
  if (nav) {
    for (const tab of mandatoryTabs) {
      if (!Array.isArray(nav.locked) || !nav.locked.includes(tab) || !Array.isArray(nav.defaults) || !nav.defaults.includes(tab) || !Array.isArray(nav.user) || !nav.user.includes(tab)) {
        return `${tab} must remain visible, enabled by default and locked`;
      }
    }
  }
  if (value.maintenance?.enabled && (!Number.isFinite(value.maintenance.expiresAt) || value.maintenance.expiresAt <= Date.now())) {
    return 'Enabled maintenance mode requires a future expiresAt timestamp';
  }
  return null;
}

function parseBody(event) {
  const raw = event.body || '';
  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return { error: 'Request body is too large' };
  try { return { value: JSON.parse(raw || '{}') }; }
  catch { return { error: 'Request body must be valid JSON' }; }
}

export async function handler(event) {
  if (event.httpMethod !== 'POST') return response(405, 'Method not allowed');
  try {
    const auth = await requireAdmin(event, 'config:write');
    if (auth.error) return auth.error;
    const parsed = parseBody(event);
    if (parsed.error) return response(400, parsed.error);
    const input = parsed.value;
    const config = input.config;
    const invalid = validateConfig(config);
    if (invalid) return response(400, invalid);
    const requestId = String(input.requestId || '').trim();
    if (!/^[A-Za-z0-9_-]{12,80}$/.test(requestId)) return response(400, 'A valid idempotency requestId is required');
    if (!Number.isInteger(input.expectedVersion) || input.expectedVersion < 0) return response(400, 'A valid expectedVersion is required');

    const configHash = hashConfig(config);
    const versionRef = db.collection('remoteConfigVersions').doc(requestId);
    const currentRef = db.collection('remoteConfig').doc('current');
    const auditRef = db.collection('auditLogs').doc();
    const commandRef = db.collection('remoteCommands').doc(requestId);
    const activeDeviceCount = (await db.collection('devices').where('lastSeenAt', '>', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)).count().get()).data().count;
    const expectedDeviceCount = Math.max(1, Number(activeDeviceCount || 0));
    const outcome = await db.runTransaction(async tx => {
      const [existing, current, existingCommand] = await Promise.all([tx.get(versionRef), tx.get(currentRef), tx.get(commandRef)]);
      if (existing.exists) {
        const prior = existing.data();
        if (prior.configHash !== configHash) return { conflict: true };
        return { duplicate: true, version: prior.version, status: prior.status, androidState: prior.androidState };
      }
      if (!existingCommand.exists) return { missingDraft: true };
      if (existingCommand.data()?.status !== 'draft' || existingCommand.data()?.configHash !== configHash || !canTransitionRemoteCommand('draft', 'published') || !canTransitionRemoteCommand('published', 'pending')) return { commandConflict: true };
      const actualVersion = current.exists ? Number(current.data().version || 0) : 0;
      if (input.expectedVersion !== actualVersion) return { stale: true, currentVersion: actualVersion };
      const version = actualVersion + 1;
      const draftMetadata = existingCommand.data();
      const rollbackMetadata = draftMetadata.isRollback ? {
        isRollback: true,
        rolledBackFromVersion: Number(draftMetadata.rolledBackFromVersion || 0),
        restoredVersion: Number(draftMetadata.restoredVersion || 0),
      } : {};
      const record = {
        version,
        config,
        configHash,
        ...rollbackMetadata,
        status: 'published', backendState: 'published', androidState: 'pending',
        requestId,
        createdBy: auth.admin.uid,
        createdAt: FieldValue.serverTimestamp(),
        expiresAt: Number.isFinite(input.expiresAt) ? input.expiresAt : null,
      };
      tx.create(versionRef, record);
      const commandRecord = {
        type: 'remote_config', version, versionId: requestId,
        ...rollbackMetadata,
        status: 'published', backendState: 'published', androidState: 'pending',
        ackCount: 0, receivedCount: 0, appliedCount: 0, rejectedCount: 0,
        expectedDeviceCount, createdBy: auth.admin.uid,
        publishedAt: FieldValue.serverTimestamp(),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      };
      tx.update(commandRef, commandRecord);
      tx.set(db.collection('remoteConfigDrafts').doc(requestId), {
        status: 'published', backendState: 'published', updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
      tx.set(currentRef, { ...record, updatedAt: FieldValue.serverTimestamp() });
      tx.create(auditRef, {
        actorUid: auth.admin.uid,
        action: 'config.published_pending_android',
        target: requestId,
        outcome: 'success',
        metadata: { version, configHash },
        createdAt: FieldValue.serverTimestamp(),
      });
      return { published: true, version, expectedDeviceCount };
    });

    if (outcome.conflict) return response(409, 'This requestId was already used for a different configuration');
    if (outcome.missingDraft) return response(409, 'Save a backend Draft before publishing this configuration');
    if (outcome.commandConflict) return response(409, 'Remote command draft is changed or no longer publishable');
    if (outcome.stale) return response(409, 'Configuration changed since this draft was loaded', { currentVersion: outcome.currentVersion });
    if (outcome.duplicate) return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ version: outcome.version, versionId: requestId, status: outcome.status, backendState: 'published', androidState: outcome.androidState || (outcome.status === 'confirmed' || outcome.status === 'rejected' ? outcome.status : 'pending'), duplicate: true }),
    };
    return {
      statusCode: 202,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
      body: JSON.stringify({ version: outcome.version, versionId: requestId, status: 'published', backendState: 'published', androidState: 'pending', expectedDeviceCount: outcome.expectedDeviceCount, message: 'Backend accepted the command. Android fetch and applied acknowledgement are still pending.' }),
    };
  } catch {
    return response(500, 'Unable to publish configuration');
  }
}
