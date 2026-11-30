import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('SecurityCenterModule keeps hooks out of the mode-dependent branch', async () => {
  const src = await readFile(new URL('../src/views/OperationalViews.jsx', import.meta.url), 'utf8');
  const start = src.indexOf('export function SecurityCenterModule');
  const end = src.indexOf('function SystemReadinessView');
  assert.ok(start >= 0 && end > start);
  assert.doesNotMatch(src.slice(start, end), /\buse(State|Effect|Memo|Callback|Ref)\b|React\.use/);
});
