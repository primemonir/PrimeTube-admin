#!/usr/bin/env node
/**
 * Browser smoke test of the REAL admin UI (Firebase stubbed, backend mocked).
 *   npm run build:e2e && npm run test:e2e        (needs: npx playwright install chromium)
 * Checks: every registered page opens from the sidebar / mobile dock Menu on desktop and
 * mobile, buttons and inputs can be exercised without runtime errors, and core menu
 * behaviors work. v2 note: "Personal Assistant" is registered and routable but has no
 * sidebar item (superseded by the Copilot sheet), so the sweep opens it via its hash
 * route; the mobile drawer opens from the dock's Menu tab (no topbar hamburger in v2).
 * E2E_DIST overrides the build folder (default dist-e2e).
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';
import { ADMIN_MODULES, ADMIN_PAGE_NAMES, hubForPage, pageSlug } from '../src/lib/module-registry.js';

const DIST = resolve(process.env.E2E_DIST || 'dist-e2e');
const PORT = Number(process.env.E2E_PORT || 4310);
if (!existsSync(join(DIST, 'index.html'))) { console.error(`Missing ${DIST}. Run "npm run build:e2e" first.`); process.exit(2); }

const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = normalize(join(DIST, pathname));
  const isFile = candidate => existsSync(candidate) && statSync(candidate).isFile();
  if (!file.startsWith(DIST) || !isFile(file)) file = join(DIST, 'index.html');
  try { res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.end(readFileSync(file)); } catch { res.statusCode = 500; res.end(); }
}).listen(PORT);

const EMPTY = { items: [], users: [], devices: [], releases: [], days: [], tickets: [], logs: [], notifications: [], admins: [], documents: [], nextCursor: null };
const DATA = {
  ...EMPTY,
  users: [{ uid: 'u1', id: 'u1', email: 'user1@example.com', displayName: 'User One', status: 'active', role: 'user' }],
  devices: [{ id: 'd1', deviceId: 'd1', uid: 'u1', model: 'Pixel 8', appVersion: '3.0.0', status: 'online' }],
  releases: [{ id: 'r1', versionName: '3.1.0', versionCode: 20, packageId: 'app.primetube', rolloutPercent: 10, status: 'draft', forceUpdate: false, sha256: 'a'.repeat(64), signingCertificateSha256: 'b'.repeat(64), downloadUrl: 'https://github.com/x/y/releases/download/v/app.apk' }],
  days: [{ date: '2026-11-19', activeUsers: 12, sessions: 40, crashes: 1 }, { date: '2026-11-20', activeUsers: 15, sessions: 55, crashes: 0 }],
  tickets: [{ id: 't1', subject: 'Help', status: 'open', priority: 'normal' }],
  items: [{ id: 'i1', title: 'Item', status: 'open' }],
  admins: [{ uid: 'a1', email: 'a@x.com', role: 'admin', active: true }],
};
const SKIP_LABEL = /sign out|log ?out|lock/i;
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`); };

const browser = await chromium.launch({ args: ['--no-sandbox'] });
async function openApp(viewport, payload) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', error => page.errors.push(error.message));
  await page.route('**/.netlify/functions/**', route => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fn === 'admin-session' ? { admin: { uid: 'test-admin-uid', role: 'super_admin', email: 'a@b.c' } } : payload) });
  });
  await page.goto(`http://localhost:${PORT}/`);
  await page.waitForSelector('.sidebar', { state: 'attached', timeout: 15000 });
  await page.waitForTimeout(400);
  return page;
}
const crumb = async page => ((await page.locator('.breadcrumb').first().innerText().catch(() => '')) || '').replace(/\s+/g, ' ');
const esc = value => value.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&');

async function sweep(viewportName, viewport, payload, label) {
  const page = await openApp(viewport, payload);
  let broken = 0;
  for (const { page: name } of ADMIN_MODULES) {
    page.errors.length = 0;
    await page.reload(); await page.waitForSelector('.sidebar', { state: 'attached' });
    if (viewportName === 'mobile') { await page.locator('.mobile-dock button', { hasText: /^\s*Menu\s*$/ }).first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(150); }
    let opened = await page.locator('.sidebar .nav-item', { hasText: new RegExp(`^\\s*${esc(name)}\\s*$`) }).first().click({ timeout: 3000 }).then(() => true).catch(() => false);
    if (!opened) {
      // No sidebar item (Personal Assistant — Copilot replaced it in nav): use its hash route.
      await page.evaluate(([hub, slug]) => { window.location.hash = `#${hub}?tab=${slug}`; }, [hubForPage(name).id, pageSlug(name)]).catch(() => {});
      await page.waitForTimeout(350);
      opened = new RegExp(esc(name)).test(await crumb(page));
    }
    await page.waitForTimeout(350);
    const inputs = page.locator('main input:not([type=file]):not([type=hidden]):not([disabled]), main textarea:not([disabled])');
    for (let i = 0; i < Math.min(await inputs.count(), 5); i += 1) {
      const el = inputs.nth(i); const type = await el.getAttribute('type').catch(() => null);
      try { if (type === 'checkbox' || type === 'radio') await el.click({ timeout: 300, force: true }); else await el.fill('test', { timeout: 300 }); } catch { /* disabled/covered */ }
    }
    const buttons = page.locator('main button:not([disabled])');
    for (let i = 0; i < Math.min(await buttons.count(), 12); i += 1) {
      const text = ((await buttons.nth(i).innerText({ timeout: 300 }).catch(() => '')) || '').trim();
      const ariaLabel = (await buttons.nth(i).getAttribute('aria-label').catch(() => '')) || '';
      // Icon-only buttons (e.g. the topbar Lock button) have no innerText — check aria-label too,
      // otherwise the exercise locks the session and the lock screen swallows every later click.
      if (SKIP_LABEL.test(text) || SKIP_LABEL.test(ariaLabel)) continue;
      await buttons.nth(i).click({ timeout: 300, force: true, noWaitAfter: true }).catch(() => {});
      await page.keyboard.press('Escape').catch(() => {});
    }
    const alive = await page.locator('.sidebar').count();
    const crashed = await page.locator('text=/Something went wrong|Application error/i').count();
    if (!opened || !alive || crashed || page.errors.length) { broken += 1; console.log(`  ✗ ${label}/${viewportName}: ${name} opened=${opened} alive=${alive} errors=${JSON.stringify(page.errors.slice(0, 2))}`); }
  }
  check(`${label}: all ${ADMIN_MODULES.length} pages open and survive button/input exercise on ${viewportName}`, broken === 0);
  await page.context().close();
}

await sweep('desktop', { width: 1366, height: 850 }, EMPTY, 'empty data');
await sweep('desktop', { width: 1366, height: 850 }, DATA, 'sample data');
await sweep('mobile', { width: 390, height: 800 }, DATA, 'sample data');

// ---- menu behaviors (mobile) ----
let page = await openApp({ width: 390, height: 800 }, EMPTY);
const sidebar = page.locator('.sidebar');
const isOpen = async () => (await sidebar.evaluate(el => el.classList.contains('sidebar-open')).catch(() => false)) || ((await sidebar.boundingBox())?.x ?? -999) >= -1;
const openDrawer = async () => { await page.locator('.mobile-dock button', { hasText: /^\s*Menu\s*$/ }).first().click(); await page.waitForTimeout(250); };
check('mobile: sidebar hidden initially', !(await isOpen()));
await openDrawer();
check('mobile: dock Menu opens the sidebar drawer', await isOpen());
await page.locator('.sidebar .nav-item', { hasText: /^\s*Users\s*$/ }).first().click(); await page.waitForTimeout(350);
check('mobile: choosing a page navigates', /Users/.test(await crumb(page)));
check('mobile: sidebar closes after choosing a page', !(await isOpen()));
await openDrawer();
await page.locator('.scrim').first().click({ force: true }).catch(() => {}); await page.waitForTimeout(250);
check('mobile: tapping the backdrop closes the menu', !(await isOpen()));
await openDrawer(); await page.keyboard.press('Escape'); await page.waitForTimeout(250);
check('mobile: Escape closes the menu', !(await isOpen()));
const dock = page.locator('.mobile-dock button');
for (let i = 0; i < await dock.count(); i += 1) { await dock.nth(i).click({ force: true }).catch(() => {}); await page.waitForTimeout(250); }
check('mobile: bottom dock works without errors', (await dock.count()) > 0 && page.errors.length === 0);
await page.context().close();

// ---- menu behaviors (desktop) ----
page = await openApp({ width: 1366, height: 850 }, EMPTY);
const search = page.getByLabel('Filter navigation');
await search.fill('secur'); await page.waitForTimeout(250);
check('desktop: sidebar search filters pages', (await page.locator('.sidebar .nav-item').allInnerTexts()).some(text => /Security Center/.test(text)));
await search.fill(''); await page.waitForTimeout(250);
// v2: the sidebar lists every hub page (30); Personal Assistant has no nav item (Copilot supersedes it).
check('desktop: clearing search restores every page', (await page.locator('.sidebar .nav-item').count()) === ADMIN_PAGE_NAMES.length - 1);
await page.keyboard.press('Control+k'); await page.waitForTimeout(300);
check('desktop: Ctrl+K opens the command palette', (await page.locator('.command-dialog').count()) === 1);
await page.locator('.command-dialog input').first().fill('devices'); await page.locator('.command-result').first().click({ force: true }); await page.waitForTimeout(350);
check('desktop: palette result navigates', /Devices/.test(await crumb(page)));
await page.keyboard.press('Control+k'); await page.waitForTimeout(250);
await page.locator('.command-dialog input').first().fill('audit'); await page.keyboard.press('Enter'); await page.waitForTimeout(350);
check('desktop: Enter in palette opens the first match', /Audit Logs/.test(await crumb(page)));
const before = await page.evaluate(() => localStorage.getItem('primeTubeAdminTheme'));
await page.getByLabel(/Switch to (light|dark) theme/).first().click(); await page.waitForTimeout(200);
check('desktop: theme toggle switches and persists', before !== await page.evaluate(() => localStorage.getItem('primeTubeAdminTheme')));
await page.locator('.profile-button').click(); await page.waitForTimeout(200);
check('desktop: profile menu shows the signed-in admin', /admin@example\.com|a@b\.c/.test(await page.locator('.profile-menu').innerText().catch(() => '')));
await page.locator('.profile-menu button', { hasText: /Sign out/ }).click(); await page.waitForTimeout(400);
check('desktop: Sign out calls Firebase signOut', await page.evaluate(() => window.__signedOut === true));
await page.context().close();
page = await openApp({ width: 1366, height: 850 }, EMPTY);
await page.getByLabel('Lock session now').first().click(); await page.waitForTimeout(350);
check('desktop: "Lock session now" shows the lock screen', /locked/i.test(await page.locator('body').innerText()));
await page.context().close();

await browser.close(); server.close();
const failed = results.filter(item => !item.ok);
console.log(`\nE2E summary: ${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
