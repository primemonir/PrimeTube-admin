import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const main = fs.readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const registry = fs.readFileSync(new URL('../src/lib/module-registry.js', import.meta.url), 'utf8');
const navigation = fs.readFileSync(new URL('../src/lib/admin-navigation.js', import.meta.url), 'utf8');
const inbox = fs.readFileSync(new URL('../src/views/ApprovalInbox.jsx', import.meta.url), 'utf8');
const dashboard = fs.readFileSync(new URL('../src/views/DashboardWorkspace.jsx', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('Approval Inbox is registered and reachable as a distinct admin module', () => {
  assert.match(registry, /\['Approval Inbox', 'governance', 'ai:read'\]/);
  assert.match(navigation, /page === 'Approval Inbox'\) return 'approvals'/);
  assert.match(main, /<ApprovalInbox key=\{moduleRefreshKey\}/);
});

test('Approval Inbox only records human decisions and enforces the no-execution response contract', () => {
  assert.match(inbox, /admin-ai-governance/);
  assert.match(inbox, /executionStatus !== 'not_authorized'/);
  assert.match(inbox, /result\.autoExecute !== false/);
  assert.match(inbox, /No operational action was executed/);
  assert.match(inbox, /Server-provided records only/);
});

test('Approval Inbox provides pending, approved, rejected and all filters', () => {
  for (const status of ['pending', 'approved', 'rejected', 'all']) assert.match(inbox, new RegExp(`filter === '${status}'`));
  assert.match(inbox, /No approval records/);
});

test('Dashboard supports named local saved views with a bounded count', () => {
  assert.match(dashboard, /primeTubeAdminSavedViews\.v1/);
  assert.match(dashboard, /slice\(-12\)/);
  assert.match(dashboard, /Save view/);
  assert.match(dashboard, /applySavedView/);
  assert.match(dashboard, /saved in this browser only/);
});

test('Approval Inbox is responsive and supports the light theme', () => {
  assert.match(css, /\.theme-light \.approval-card/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /\.approval-evidence/);
});

test('data tables support per-module column preferences without changing export fields', () => {
  const dataModule = fs.readFileSync(new URL('../src/views/DataModule.jsx', import.meta.url), 'utf8');
  assert.match(dataModule, /primeTubeAdminTableColumns\.v1/);
  assert.match(dataModule, /displayedColumns\.map/);
  assert.match(dataModule, /Restore default columns/);
  assert.match(dataModule, /Export still includes all standard fields/);
  assert.match(dataModule, /nextVisible\.length === 0/);
});

test('command palette exposes modal semantics and traps keyboard focus', () => {
  assert.match(main, /role="dialog" aria-modal="true"/);
  assert.match(main, /event\.shiftKey/);
  assert.match(main, /last\.focus\(\)/);
  assert.match(main, /first\.focus\(\)/);
});

test('table column preferences recover safely when stored selection is empty or stale', () => {
  const dataModule = fs.readFileSync(new URL('../src/views/DataModule.jsx', import.meta.url), 'utf8');
  assert.match(dataModule, /const displayedColumns = savedColumns\.length \? savedColumns : columns/);
});
