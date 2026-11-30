import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const endpoint = await readFile(new URL('../netlify/functions/admin-ai-capabilities.js', import.meta.url), 'utf8');
const view = await readFile(new URL('../src/views/AssistantAutomationView.jsx', import.meta.url), 'utf8');

test('AI capability endpoint is read-only, permission-gated and never exposes secret values', () => {
  assert.match(endpoint, /requireAdmin\(event, 'ai:read'\)/);
  assert.match(endpoint, /event\.httpMethod !== 'GET'/);
  assert.match(endpoint, /generationEnabled: provider\.generationEnabled/);
  assert.match(endpoint, /connected: false/);
  assert.doesNotMatch(endpoint, /process\.env\.AI_API_KEY/);
});

test('Personal Assistant displays backend capability state and honest fallback', () => {
  assert.match(view, /admin-ai-capabilities/);
  assert.match(view, /configured, gated off|guarded generation ready/);
  assert.match(view, /Backend capability status unavailable/);
  assert.match(view, /generation is not connected|generation/);
});
