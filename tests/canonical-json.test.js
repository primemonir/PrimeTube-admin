import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalJson, hashConfig } from '../netlify/functions/lib/canonical-json.js';

test('canonical JSON sorts object keys recursively while preserving array order', () => {
  assert.equal(canonicalJson({ z: 1, a: { y: 2, b: 3 }, list: [2, 1] }), '{"a":{"b":3,"y":2},"list":[2,1],"z":1}');
});

test('canonical config hash is independent of object insertion order', () => {
  assert.equal(hashConfig({ b: true, a: 1 }), hashConfig({ a: 1, b: true }));
});
