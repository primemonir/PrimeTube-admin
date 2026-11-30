import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const component = fs.readFileSync(new URL('../src/views/DashboardWorkspace.jsx', import.meta.url), 'utf8');
const main = fs.readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
const css = fs.readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

test('premium Command Center replaces the former monolithic dashboard view', () => {
  assert.match(main, /<DashboardWorkspace\s+user=\{authenticatedUser\}\s+refreshKey=\{moduleRefreshKey\}\s+isOnline=/);
  assert.match(component, /PRIME COMMAND CENTER/);
  assert.match(component, /Open command palette/);
  assert.match(component, /Run diagnostics/);
});

test('dashboard supports persisted widget visibility, ordering and density preferences', () => {
  assert.match(component, /primeTubeAdminDashboardLayout\.v1/);
  assert.match(component, /toggleWidget/);
  assert.match(component, /moveWidget/);
  assert.match(component, /Restore default layout/);
  assert.match(component, /Widget density/);
  assert.match(css, /dashboard-density-compact/);
});

test('dashboard labels telemetry and API reachability without inventing live health metrics', () => {
  assert.match(component, /No telemetry available/);
  assert.match(component, /Admin API reachable/);
  assert.match(component, /connection probe is not a full system health check/);
  assert.match(component, /No analytics data received/);
});

test('dashboard layout remains responsive and honors light theme', () => {
  assert.match(css, /\.theme-light \.command-hero/);
  assert.match(css, /@media\(max-width:760px\)/);
  assert.match(css, /@media\(max-width:420px\)/);
  assert.match(css, /\.dashboard-widget\.metrics-grid/);
});
