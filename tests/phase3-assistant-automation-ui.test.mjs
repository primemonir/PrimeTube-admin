import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ADMIN_PAGE_NAMES } from '../src/lib/module-registry.js';
import { getAdminPageKind } from '../src/lib/admin-navigation.js';

const view = await readFile(new URL('../src/views/AssistantAutomationView.jsx', import.meta.url), 'utf8');
const main = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
const endpoint = await readFile(new URL('../netlify/functions/admin-automation.js', import.meta.url), 'utf8');
const rbac = await readFile(new URL('../netlify/functions/lib/rbac-policy.js', import.meta.url), 'utf8');

test('Phase 3 assistant, automation and bot modules are registered and routed', () => {
  for (const page of ['Personal Assistant', 'Automation Center', 'Bot Management']) assert.ok(ADMIN_PAGE_NAMES.includes(page));
  assert.equal(getAdminPageKind('Personal Assistant'), 'assistant');
  assert.equal(getAdminPageKind('Automation Center'), 'automation');
  assert.equal(getAdminPageKind('Bot Management'), 'automation');
  assert.match(main, /PersonalAssistantView/);
  assert.match(main, /AutomationCenterView/);
  assert.match(main, /BotManagementView/);
  assert.match(main, /BotManagementView user=/);
});

test('assistant is explicitly read-only and does not claim an LLM connection', () => {
  assert.match(view, /Provider generation is server-gated/);
  assert.match(view, /No privileged actions/);
  assert.match(view, /Published internal source/);
});

test('automation UI communicates that approval does not execute workflows', () => {
  assert.match(view, /executionStatus !== 'not_available'/);
  assert.match(view, /no webhook, external action, or destructive operation is executed/);
  assert.match(view, /Submit for approval/);
});

test('automation endpoint uses server-side RBAC, transactions and audit records', () => {
  assert.match(endpoint, /requireAdmin\(event, 'automation:read'\)/);
  assert.match(endpoint, /requireAdmin\(event, permission\)/);
  assert.match(endpoint, /db\.runTransaction/);
  assert.match(endpoint, /auditLogs/);
  assert.match(endpoint, /enabled: false/);
  assert.match(endpoint, /autoExecute: false/);
  assert.match(endpoint, /\['approve', 'reject', 'disable'\]/);
  assert.match(rbac, /automation:approve/);
  assert.match(rbac, /automation:write/);
});

test('Knowledge Base is registered, routed and protected by AI read/write permissions', () => {
  for (const page of ['Knowledge Base']) assert.ok(ADMIN_PAGE_NAMES.includes(page));
  assert.equal(getAdminPageKind('Knowledge Base'), 'knowledge');
  assert.match(main, /KnowledgeBaseView/);
  assert.match(rbac, /ai:write/);
  assert.match(view, /admin-ai-knowledge/);
  assert.match(view, /Only published documents are searchable/);
  assert.match(view, /Source:|citation/);
});

test('knowledge endpoint uses server authorization, bounded parsing, transactions and audit records', async () => {
  const knowledge = await readFile(new URL('../netlify/functions/admin-ai-knowledge.js', import.meta.url), 'utf8');
  const policy = await readFile(new URL('../netlify/functions/lib/ai-knowledge-policy.js', import.meta.url), 'utf8');
  assert.match(knowledge, /requireAdmin\(event, 'ai:read'\)/);
  assert.match(knowledge, /requireAdmin\(event, 'ai:write'\)/);
  assert.match(knowledge, /parseJsonBody\(event, 16 \* 1024\)/);
  assert.match(knowledge, /db\.runTransaction/);
  assert.match(knowledge, /auditLogs/);
  assert.match(policy, /MAX_CONTENT = 12000/);
  assert.match(policy, /admin_only/);
  assert.match(policy, /kb:\$\{document\.id\}:v/);
});

test('AI knowledge write permission is restricted to administrator roles', async () => {
  const policy = await readFile(new URL('../netlify/functions/lib/rbac-policy.js', import.meta.url), 'utf8');
  const { PERMISSIONS } = await import('../netlify/functions/lib/rbac-policy.js');
  assert.ok(PERMISSIONS.super_admin.includes('*'));
  assert.ok(PERMISSIONS.admin.includes('ai:write'));
  assert.ok(!PERMISSIONS.operator.includes('ai:write'));
  assert.ok(!PERMISSIONS.viewer.includes('ai:write'));
  assert.match(policy, /ai:write/);
});

test('knowledge audit records exclude document body content', async () => {
  const knowledge = await readFile(new URL('../netlify/functions/admin-ai-knowledge.js', import.meta.url), 'utf8');
  assert.match(knowledge, /contentLength: validation\.value\.content\.length/);
  assert.doesNotMatch(knowledge, /metadata:\s*\{[^}]*content:\s*validation\.value\.content/s);
});
