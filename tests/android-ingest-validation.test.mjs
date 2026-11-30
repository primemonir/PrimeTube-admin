import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAndroidIngestBody, safeUid, countsTowardAndroidIngestQuota } from '../netlify/functions/lib/android-ingest-validation.js';

const valid = {
  platform: 'android',
  appVersion: '3.0.0',
  deviceId: 'app_scoped_random_device_id_12345',
  eventId: 'event_id_random_123456789',
  consentEpoch: 'consent_epoch_1234567890',
  eventType: 'device_register',
  consent: true,
  pushPermission: 'unknown',
};

const parse = value => parseAndroidIngestBody(JSON.stringify(value));

test('accepts a minimized, consented Android device event', () => {
  const result = parse(valid);
  assert.equal(result.error, undefined);
  assert.equal(result.value.platform, 'android');
  assert.equal(result.value.consent, true);
  assert.equal(result.value.pushPermission, 'unknown');
});

test('rejects absent or oversized request bodies', () => {
  assert.match(parseAndroidIngestBody('')?.error || '', /missing or too large/);
  assert.match(parseAndroidIngestBody('x'.repeat(16_385)).error, /missing or too large/);
});

test('rejects malformed JSON and non-object payloads', () => {
  assert.equal(parseAndroidIngestBody('{').error, 'Invalid JSON body');
  assert.equal(parseAndroidIngestBody('[]').error, 'Invalid request body');
});

test('requires Android platform, explicit consent and known event types', () => {
  assert.match(parse({ ...valid, platform: 'web' }).error, /Only Android/);
  assert.match(parse({ ...valid, consent: false }).error, /consent/);
  assert.match(parse({ ...valid, eventType: 'watch_history' }).error, /Unsupported/);
});

test('rejects malformed identifiers and versions', () => {
  assert.match(parse({ ...valid, deviceId: 'serial-number' }).error, /deviceId/);
  assert.match(parse({ ...valid, eventId: 'short' }).error, /eventId/);
  assert.match(parse({ ...valid, appVersion: 'x'.repeat(33) }).error, /appVersion/);
  assert.match(parse({ ...valid, consentEpoch: 'short' }).error, /consentEpoch/);
});

test('does not trust unknown push permission values', () => {
  const result = parse({ ...valid, pushPermission: 'secret' });
  assert.equal(result.value.pushPermission, 'unknown');
});

test('accepts only bounded Firebase UID characters', () => {
  assert.equal(safeUid('firebase:uid_123'), true);
  assert.equal(safeUid('bad/uid'), false);
  assert.equal(safeUid(''), false);
});


test('accepts explicit diagnostics consent revocation without telemetry consent', () => {
  const body = JSON.stringify({ platform: 'android', appVersion: '3.0.0', deviceId: 'AbCdEf0123456789_-XY', eventId: 'evt_1234567890abcdef', consentEpoch: 'consent_epoch_1234567890', eventType: 'consent_revoked', consent: false, pushPermission: 'unknown' });
  const parsed = parseAndroidIngestBody(body);
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.value.eventType, 'consent_revoked');
  assert.equal(parsed.value.consent, false);
});

test('rejects consent revocation if consent is still true', () => {
  const body = JSON.stringify({ platform: 'android', appVersion: '3.0.0', deviceId: 'AbCdEf0123456789_-XY', eventId: 'evt_1234567890abcdef', consentEpoch: 'consent_epoch_1234567890', eventType: 'consent_revoked', consent: true, pushPermission: 'unknown' });
  assert.match(parseAndroidIngestBody(body).error, /consent state/i);
});

test('consent revocation bypasses the daily telemetry quota', () => {
  assert.equal(countsTowardAndroidIngestQuota('consent_revoked'), false);
  assert.equal(countsTowardAndroidIngestQuota('heartbeat'), true);
  assert.equal(countsTowardAndroidIngestQuota('device_register'), true);
});
