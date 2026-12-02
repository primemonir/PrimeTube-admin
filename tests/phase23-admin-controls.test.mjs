import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { decodeCollectionCursor, encodeCollectionCursor } from '../netlify/functions/lib/collection-pagination.js';
import { decodeSearchCursor, encodeSearchCursor } from '../netlify/functions/lib/search-pagination.js';
import { parseAndroidIngestBody } from '../netlify/functions/lib/android-ingest-validation.js';

const source = async path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('collection cursor round-trips and rejects unsafe data', () => {
  const cursor = encodeCollectionCursor({ timestamp: 1795000000000, id: 'record_123' });
  assert.deepEqual(decodeCollectionCursor(cursor), { timestamp: 1795000000000, id: 'record_123' });
  assert.equal(decodeCollectionCursor('%%%'), null);
  assert.equal(encodeCollectionCursor({ timestamp: -1, id: 'x' }), null);
});

test('search cursor supports ordered online presence pagination', () => {
  const cursor = encodeSearchCursor('jihad mondol', 'firebase_uid_123456789', 1795000000000);
  assert.deepEqual(decodeSearchCursor(cursor), { value: 'jihad mondol', uid: 'firebase_uid_123456789', timestamp: 1795000000000 });
  assert.equal(decodeSearchCursor('unsafe'), null);
});

test('Android heartbeat is an accepted, consented event type', () => {
  const body = { platform: 'android', appVersion: '3.0.1', deviceId: 'app_scoped_device_id_123456', eventId: 'heartbeat_event_123456789', consentEpoch: 'consent_epoch_1234567890', eventType: 'heartbeat', consent: true, pushPermission: 'granted' };
  const result = parseAndroidIngestBody(JSON.stringify(body));
  assert.equal(result.error, undefined);
  assert.equal(result.value.eventType, 'heartbeat');
  assert.match(parseAndroidIngestBody(JSON.stringify({ ...body, consent: false })).error, /consent/);
});

test('user search queries normalized fields and supports UID exact lookup', async () => {
  const api = await source('netlify/functions/admin-user-search.js');
  assert.match(api, /displayNameLower/);
  assert.match(api, /emailLower/);
  assert.match(api, /collection\('users'\)\.doc\(q\)/);
  assert.match(api, /startAfter\(cursor\.value, cursor\.uid\)/);
  assert.match(api, /onlineUntil/);
});

test('force logout revokes refresh tokens and persists session invalidation', async () => {
  const api = await source('netlify/functions/admin-user-force-logout.js');
  assert.match(api, /requireAdmin\(event, 'users:force_logout'\)/);
  assert.match(api, /revokeRefreshTokens\(uid\)/);
  assert.match(api, /sessionEpoch: FieldValue\.increment\(1\)/);
  assert.match(api, /user\.force_logout/);
});

test('application role changes are distinct from administrator dashboard roles', async () => {
  const api = await source('netlify/functions/admin-user-role.js');
  assert.match(api, /\['user', 'moderator', 'admin'\]/);
  assert.match(api, /roleScope: 'application_only'/);
  assert.match(api, /Only a super administrator may assign the app admin role/);
  assert.match(api, /user\.app_role_updated/);
});

test('permanent deletion requires exact UID confirmation and retains audit evidence', async () => {
  const api = await source('netlify/functions/admin-user-delete.js');
  assert.match(api, /confirmation !== uid/);
  assert.match(api, /adminAuth\.deleteUser\(uid\)/);
  assert.match(api, /collection\('supportTickets'\)/);
  assert.match(api, /collection\('crashReports'\)/);
  assert.match(api, /user\.permanently_deleted/);
  assert.match(api, /retainedAuditRecord: true/);
});

test('server-side user index backfill is restricted by a dedicated permission', async () => {
  const api = await source('netlify/functions/admin-user-index.js');
  assert.match(api, /requireAdmin\(event,'users:index'\)/);
  assert.match(api, /adminAuth\.listUsers\(500,pageToken\)/);
  assert.match(api, /displayNameLower/);
  assert.match(api, /emailLower/);
});

test('Android sync requires Firebase Auth and App Check and persists acknowledgements transactionally', async () => {
  const poll = await source('netlify/functions/android-config.js');
  const ack = await source('netlify/functions/android-remote-ack.js');
  const publish = await source('netlify/functions/admin-config-publish.js');
  assert.match(poll, /verifyIdToken\(bearerToken, true\)/);
  assert.match(poll, /verifyToken\(appCheck\)/);
  assert.match(ack, /runTransaction/);
  assert.match(ack, /ackSnap\.exists/);
  assert.match(ack, /'confirmed'/);
  assert.match(ack, /'rejected'/);
  assert.match(ack, /'received'/);
  assert.match(publish, /expectedDeviceCount/);
  assert.match(publish, /backendState: 'published'/);
  assert.match(publish, /androidState: 'pending'/);
});

test('Devices, support, crash and audit APIs expose cursor pagination', async () => {
  for (const file of ['admin-devices.js','admin-support.js','admin-crashes.js','admin-audit.js']) {
    const api = await source(`netlify/functions/${file}`);
    assert.match(api, /decodeCollectionCursor/);
    assert.match(api, /encodeCollectionCursor/);
    assert.match(api, /nextCursor/);
  }
});

test('configuration UI displays pending, partially applied and confirmed states', async () => {
  const ui = await source('src/views/ControlView.jsx');
  assert.match(ui, /Pending \(Awaiting Android Fetch\)/);
  assert.match(ui, /Received \(Android Fetched\)/);
  assert.match(ui, /Confirmed \/ Applied/);
  assert.match(ui, /Published \(Backend Accepted\)/);
  assert.match(ui, /admin-config-publish/);
  assert.match(ui, /admin-config-state/);
});

test('modular views are lazy loaded and shared components are extracted', async () => {
  const main = await source('src/main.jsx');
  assert.match(main, /lazyWithRetry\(\(\) => import\("\.\/views\/UsersView\.jsx"\)\)/);
  assert.match(main, /lazyWithRetry\(\(\) => import\("\.\/views\/AnalyticsView\.jsx"\)\)/);
  assert.match(main, /lazyWithRetry\(\(\) => import\("\.\/views\/SupportView\.jsx"\)\)/);
  for (const file of ['ConfirmDialog.jsx','PaginationControls.jsx','ToastViewport.jsx']) assert.ok((await source(`src/components/${file}`)).length > 100);
  assert.match(await source('src/views/ControlView.jsx'), /export default ConfigurationModule/);
});

test('administrator RBAC does not grant destructive user permissions to ordinary admins', async () => {
  const api = await source('netlify/functions/lib/rbac-policy.js');
  const adminRole = api.match(/admin:\s*\[([^\]]+)\]/)?.[1] || '';
  assert.doesNotMatch(adminRole, /users:delete|users:index/);
  assert.ok(api.includes("super_admin: Object.freeze(['*'])"));
});

test('heartbeat presence is polled by the Users and Devices views', async () => {
  const view = await source('src/views/DataModule.jsx');
  assert.match(view, /\["Users", "Devices"\]/);
  assert.match(view, /setInterval\(\(\) => load\(\), 30000\)/);
  assert.match(view, /onlineCount/);
});

test('Android ingestion does not accept or persist IP address or location fields', async () => {
  const validation = await source('netlify/functions/lib/android-ingest-validation.js');
  const ingest = await source('netlify/functions/android-ingest.js');
  assert.doesNotMatch(validation, /ipAddress|latitude|longitude|preciseLocation/);
  assert.doesNotMatch(ingest, /ipAddress|latitude|longitude|preciseLocation/);
});
