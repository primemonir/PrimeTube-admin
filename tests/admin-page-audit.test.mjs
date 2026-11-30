import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { ADMIN_PAGE_NAMES } from '../src/lib/module-registry.js';

const main = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
const ops = await readFile(new URL('../src/views/OperationsWorkspaceViews.jsx', import.meta.url), 'utf8');
const status = await readFile(new URL('../docs/ADMIN-PAGE-AUDIT-2026-11-18.md', import.meta.url), 'utf8');
const control = await readFile(new URL('../src/views/ControlView.jsx', import.meta.url), 'utf8');

test('dedicated Live Operations, Upstream Tracker and Build History routes are wired', () => {
  assert.match(main, /active === "Live Operations" \? <LiveOperationsView/);
  assert.match(main, /active === "Upstream Tracker" \? <UpstreamTrackerView/);
  assert.match(main, /active === "Build History" \? <BuildHistoryView/);
  for (const name of ['LiveOperationsView', 'UpstreamTrackerView', 'BuildHistoryView']) assert.match(ops, new RegExp(`export function ${name}`));
});

test('all 31 registered pages are individually assessed in the audit document', () => {
  assert.equal(ADMIN_PAGE_NAMES.length, 31);
  for (const page of ADMIN_PAGE_NAMES) assert.ok(status.includes(`| ${page} |`), `Missing audit row for ${page}`);
});

test('Build History clearly distinguishes release registrations from CI build history', () => {
  assert.match(ops, /not a CI build log/);
  assert.match(ops, /CI provider history is not connected/);
});

test('App Settings controls affect the dashboard shell and reset only their own local section', () => {
  assert.match(main, /--surface-radius/);
  assert.match(main, /density-compact/);
  assert.match(main, /motion-disabled/);
  assert.match(main, /setUiTheme=\{setUiTheme\}/);
  assert.match(control, /Admin Console preferences saved on this browser only/);
  assert.match(control, /const defaults =/);
  assert.match(control, /Existing server history was not deleted/);
});
