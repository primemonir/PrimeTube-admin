import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { parseBoundedJson } from '../netlify/functions/lib/request-validation.js';

test('parseBoundedJson accepts bounded JSON objects', () => {
  assert.deepEqual(parseBoundedJson({ body: '{"a":1}' }), { a: 1 });
  assert.deepEqual(parseBoundedJson({}), {});
});

test('parseBoundedJson rejects oversized, non-object and malformed bodies', () => {
  assert.throws(() => parseBoundedJson({ body: JSON.stringify({ x: 'é'.repeat(9000) }) }, 16384), /too large/);
  assert.throws(() => parseBoundedJson({ body: 'null' }), /JSON object/);
  assert.throws(() => parseBoundedJson({ body: '[1]' }), /JSON object/);
  assert.throws(() => parseBoundedJson({ body: '{bad' }));
});

test('no Admin function parses event.body without a byte limit', async () => {
  const dir = new URL('../netlify/functions/', import.meta.url);
  for (const name of await readdir(dir)) {
    if (!/^admin-.*\.m?js$/.test(name)) continue;
    const src = await readFile(new URL(name, dir), 'utf8');
    assert.doesNotMatch(src, /JSON\.parse\(event\.body/, `${name} must use a bounded parser`);
  }
});
