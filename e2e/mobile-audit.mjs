#!/usr/bin/env node
/**
 * Mobile usability audit of every admin page at 320/360/390/412 px (needs `npm run build:e2e`).
 *   npm run audit:mobile
 * FAILS on: horizontal page overflow, text clipped by its container, inputs below 16px (iOS zooms the
 *           page on focus), content hidden behind the bottom dock. Data contains 70-character unbroken IDs.
 * Viewports: 320, 360, 390, 412 px portrait plus 740x360 landscape (override with WIDTHS=320,360 or VIEWPORTS=320x640).
 * REPORTS (does not fail): touch targets under 40px, text under 11px.
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';
import { ADMIN_MODULES, hubForPage, pageSlug } from '../src/lib/module-registry.js';

const DIST = resolve(process.env.E2E_DIST || 'dist-e2e');
const PORT = Number(process.env.E2E_PORT || 4340);
const VIEWPORTS = process.env.VIEWPORTS ? process.env.VIEWPORTS.split(',').map(v => v.split('x').map(Number))
  : (process.env.WIDTHS ? process.env.WIDTHS.split(',').map(Number).map(w => [w, Math.round(w * 2.05)]) : [[320, 656], [360, 738], [390, 800], [412, 844], [740, 360]]);
if (!existsSync(join(DIST, 'index.html'))) { console.error(`Missing ${DIST}. Run "npm run build:e2e" first.`); process.exit(2); }
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let file = normalize(join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.end(readFileSync(file));
}).listen(PORT);

const LONG = 'a'.repeat(70);
const DATA = {
  items: [{ id: 'i1', title: 'Item', status: 'open' }], logs: [], notifications: [], documents: [], nextCursor: null,
  users: [{ uid: LONG, id: 'u1', email: 'very.long.email.address.for.testing@example-company-domain.com', displayName: 'User With A Very Long Display Name', status: 'active', role: 'user' }],
  devices: [{ id: LONG, uid: LONG, platform: 'android', appVersion: '3.0.0', pushPermission: 'granted', lastSeenAt: '2026-11-20T10:00:00Z' }],
  releases: [{ id: 'r1', versionName: '3.1.0', packageId: 'app.primetube', rolloutPercent: 10, status: 'draft' }],
  tickets: [{ id: 't1', subject: 'Help', status: 'open' }], admins: [{ uid: 'a1', email: 'a@x.com', role: 'admin', active: true }],
};
const BY_FUNCTION = { 'admin-devices': { devices: DATA.devices, nextCursor: null }, 'admin-users': { users: DATA.users, nextCursor: null }, 'admin-support': { tickets: DATA.tickets, nextCursor: null }, 'admin-analytics': { days: [{ date: '2026-11-20', activeUsers: 15, sessions: 55, crashes: 0 }] }, 'admin-releases': { releases: DATA.releases } };

function inspect() {
  const vw = document.documentElement.clientWidth;
  const visible = el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return null; const r = el.getBoundingClientRect(); return r.width < 1 || r.height < 1 ? null : r; };
  const clipped = el => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const o = getComputedStyle(e).overflowX; if ((o === 'auto' || o === 'scroll') && e.scrollWidth > e.clientWidth) return true; if (o === 'hidden' && e.getBoundingClientRect().right <= vw + 1) return true; } return false; };
  const out = { scrollW: document.documentElement.scrollWidth, vw, overflow: [], clipped: [], smallTap: [], zoomInputs: [], tiny: 0, dockGap: null };
  for (const el of document.querySelectorAll('main *, .topbar *')) { const r = visible(el); if (r && r.right > vw + 1 && !clipped(el) && getComputedStyle(el).position !== 'fixed') out.overflow.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`); }
  for (const el of document.querySelectorAll('main *, .topbar *')) {
    const r = visible(el); if (!r || el.closest('.responsive-table thead')) continue; const cs = getComputedStyle(el);
    const hasText = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (hasText && (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && cs.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2) out.clipped.push(`${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} ${el.scrollWidth}>${el.clientWidth}`);
  }
  for (const el of document.querySelectorAll('main button, main select, main input:not([type=hidden]), main textarea, .topbar button, .mobile-dock button')) {
    const r = visible(el); if (!r) continue; const tag = el.tagName;
    if (r.height < 40 && !(tag === 'INPUT' && /checkbox|radio/.test(el.type))) out.smallTap.push(`${tag.toLowerCase()}.${String(el.className).split(' ')[0]} ${Math.round(r.width)}x${Math.round(r.height)}`);
    if ((tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') && parseFloat(getComputedStyle(el).fontSize) < 16 && !/checkbox|radio|range/.test(el.type || '')) out.zoomInputs.push(`${tag.toLowerCase()}.${String(el.className).split(' ')[0]}`);
  }
  for (const el of document.querySelectorAll('main *')) { if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()) || !visible(el)) continue; if (parseFloat(getComputedStyle(el).fontSize) < 11) out.tiny += 1; }
  const dock = document.querySelector('.mobile-dock');
  if (dock) {
    const scroller = document.scrollingElement;
    // The app sets html{scroll-behavior:smooth}: a scripted scrollTop assignment would
    // still be animating when measured, faking thousands of px "hidden behind the dock".
    // Force instant scrolling for the measurement, then restore.
    const prevBehavior = scroller.style.scrollBehavior; scroller.style.scrollBehavior = 'auto';
    scroller.scrollTop = scroller.scrollHeight; void scroller.scrollHeight;
    const bottoms = [...document.querySelectorAll('main *')].filter(el => visible(el) && ![...(function* () { for (let e = el; e && e !== document.body; e = e.parentElement) yield getComputedStyle(e).position; }())].some(p => p === 'fixed' || p === 'sticky')).map(el => el.getBoundingClientRect().bottom);
    out.dockGap = Math.round(dock.getBoundingClientRect().top - Math.max(0, ...bottoms));
    scroller.scrollTop = 0; scroller.style.scrollBehavior = prevBehavior;
  }
  return out;
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
let failures = 0;
for (const [width, height] of VIEWPORTS) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width, height }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.route('**/.netlify/functions/**', route => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fn === 'admin-session' ? { admin: { uid: 'test-admin-uid', role: 'super_admin', email: 'admin@example.com' } } : (BY_FUNCTION[fn] || DATA)) });
  });
  await page.goto(`http://localhost:${PORT}/`); await page.waitForSelector('.sidebar', { state: 'attached' }); await page.waitForTimeout(300);
  const problems = []; const taps = new Map(); let tiny = 0;
  for (const { page: name } of ADMIN_MODULES) {
    // v2 shell: no topbar hamburger — the drawer opens from the dock's Menu tab.
    await page.locator('.mobile-dock button', { hasText: /^\s*Menu\s*$/ }).first().click({ timeout: 2000 }).catch(() => {}); await page.waitForTimeout(120);
    const opened = await page.locator('.sidebar .nav-item', { hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\s*$`) }).first().click({ timeout: 3000 }).then(() => true).catch(() => false);
    if (!opened) {
      // No sidebar item (Personal Assistant — Copilot replaced it in nav): use its hash route.
      await page.evaluate(([hub, slug]) => { window.location.hash = `#${hub}?tab=${slug}`; }, [hubForPage(name).id, pageSlug(name)]).catch(() => {});
    }
    await page.waitForTimeout(400);
    const r = await page.evaluate(inspect);
    if (r.scrollW > r.vw + 1 || r.overflow.length) problems.push(`${name}: horizontal overflow (${[...new Set(r.overflow)].slice(0, 3).join(', ') || `${r.scrollW}>${r.vw}`})`);
    if (r.clipped.length) problems.push(`${name}: text clipped (${[...new Set(r.clipped)].slice(0, 3).join(', ')})`);
    if (r.zoomInputs.length) problems.push(`${name}: inputs under 16px (${[...new Set(r.zoomInputs)].slice(0, 3).join(', ')})`);
    if (r.dockGap !== null && r.dockGap < 0) problems.push(`${name}: last ${-r.dockGap}px hidden behind the dock`);
    for (const t of r.smallTap) taps.set(t, (taps.get(t) || 0) + 1); tiny += r.tiny;
  }
  failures += problems.length;
  console.log(`\n${width}x${height}: ${problems.length ? `${problems.length} problem(s)` : 'OK'} | touch targets <40px: ${taps.size} kinds | text <11px: ${tiny}`);
  for (const p of problems.slice(0, 10)) console.log(`  ✗ ${p}`);
  for (const [k, n] of [...taps.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4)) console.log(`  · ${k} (${n} pages)`);
  await context.close();
}
await browser.close(); server.close();
process.exit(failures ? 1 : 0);
