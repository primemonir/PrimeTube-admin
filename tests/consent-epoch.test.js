import test from 'node:test';
import assert from 'node:assert/strict';
import { compareConsentEpoch } from '../netlify/functions/lib/consent-epoch.js';

test('consent epochs are monotonically ordered and reject stale heartbeat/revocation', () => {
  assert.equal(compareConsentEpoch('00000000000000000012', '00000000000000000011'), 1);
  assert.equal(compareConsentEpoch('00000000000000000010', '00000000000000000011'), -1);
  assert.equal(compareConsentEpoch('00000000000000000011', '00000000000000000011'), 0);
});

test('new decimal epochs supersede legacy UUID epochs; legacy events cannot overwrite new epochs', () => {
  assert.equal(compareConsentEpoch('00000000000000000015', 'e1f4b7a0-legacy-epoch'), 1);
  assert.equal(compareConsentEpoch('e1f4b7a0-legacy-epoch', '00000000000000000015'), -1);
});
