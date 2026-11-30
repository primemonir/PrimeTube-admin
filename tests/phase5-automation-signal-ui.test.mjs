import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('Automation Center records signals through the gated backend endpoint only', async () => {
  const source = await readFile(new URL('../src/views/AssistantAutomationView.jsx', import.meta.url), 'utf8');
  assert.match(source, /admin-automation-events/);
  assert.match(source, /dispatchEnabled !== false/);
  assert.match(source, /sideEffectsAllowed !== false/);
});
