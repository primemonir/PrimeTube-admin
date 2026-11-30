import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const ui = await readFile(new URL('../src/main.jsx', import.meta.url), 'utf8');
const dataView = await readFile(new URL('../src/views/DataModule.jsx', import.meta.url), 'utf8');
const toast = await readFile(new URL('../src/components/ToastViewport.jsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const usersApi = await readFile(new URL('../netlify/functions/admin-users.js', import.meta.url), 'utf8');
const actionApi = await readFile(new URL('../netlify/functions/admin-user-action.js', import.meta.url), 'utf8');

test('user workspace exposes server-side search, status filtering and scoped exports', () => {
  assert.match(dataView, /admin-user-search/);
  assert.match(dataView, /Search all users by name, email or UID/);
  assert.match(dataView, /setUserStatusFilter/);
  assert.match(dataView, /exportRows\("csv"\)/);
  assert.match(dataView, /exportRows\("json"\)/);
  assert.match(dataView, /current-page records exported/);
});

test('ban/unban requires a reusable confirmation dialog before API mutation', () => {
  assert.match(dataView, /ConfirmDialog/);
  assert.match(dataView, /kind:"status"/);
  assert.match(dataView, /runConfirmedUserAction/);
  assert.doesNotMatch(dataView, /window\.confirm\(/);
  assert.match(actionApi, /requireAdmin\(event, 'users:write'\)/);
  assert.match(actionApi, /adminAuth\.updateUser\(uid, \{ disabled: status === 'disabled' \}\)/);
  assert.match(actionApi, /revokeRefreshTokens/);
});

test('copy UID and accessible toast feedback are wired', () => {
  assert.match(dataView, /navigator\.clipboard\.writeText\(uid\)/);
  assert.match(toast, /aria-live="polite"/);
  assert.match(toast, /toast-notice/);
  assert.match(ui, /ToastViewport/);
});

test('user query is server-side and pagination remains capped', () => {
  assert.match(dataView, /functionName = "admin-user-search"/);
  assert.doesNotMatch(dataView, /const visibleRows = active === "Users" \? rows\.filter/);
  assert.match(usersApi, /Math\.min\(Math\.max\(Number\(event\.queryStringParameters\?\.limit\) \|\| 25, 1\), 50\)/);
  assert.match(usersApi, /startAfter\(new Date\(cursor\.lastSeenAt\), cursor\.uid\)/);
});

test('responsive and reduced-motion polish is present', () => {
  assert.match(css, /\.user-table-tools/);
  assert.match(css, /\.confirm-backdrop/);
  assert.match(css, /prefers-reduced-motion:reduce/);
});

test('light/dark theme preference persists locally and has explicit accessible toggle', () => {
  assert.match(ui, /primeTubeAdminTheme/);
  assert.match(ui, /Switch to \$\{uiTheme === "dark" \? "light" : "dark"\} theme/);
  assert.match(css, /\.app-shell\.theme-light/);
});
