#!/usr/bin/env node
/**
 * Text-contrast audit of every admin page in both themes (needs `npm run build:e2e` first).
 *   npm run audit:contrast            -> report elements below 4.5:1 (WCAG AA body text)
 *   RATIO=3 npm run audit:contrast    -> only report below 3:1 (large text / UI minimum)
 * Skips text on gradient backgrounds (cannot be measured reliably). Exits 1 if anything is below RATIO.
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';
import { ADMIN_MODULES } from '../src/lib/module-registry.js';

const DIST = resolve(process.env.E2E_DIST || 'dist-e2e');
const PORT = Number(process.env.E2E_PORT || 4320);
const RATIO = Number(process.env.RATIO || 4.5);
if (!existsSync(join(DIST, 'index.html'))) { console.error(`Missing ${DIST}. Run "npm run build:e2e" first.`); process.exit(2); }
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let file = normalize(join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.end(readFileSync(file));
}).listen(PORT);

const DATA = {
  items: [{ id: 'i1', title: 'Item', status: 'open' }], logs: [], notifications: [], documents: [], nextCursor: null,
  users: [{ uid: 'u1', id: 'u1', email: 'user1@example.com', displayName: 'User One', status: 'active', role: 'user' }],
  devices: [{ id: 'd1', deviceId: 'd1', uid: 'u1', model: 'Pixel 8', appVersion: '3.0.0', status: 'online', platform: 'android' }],
  releases: [{ id: 'r1', versionName: '3.1.0', packageId: 'app.primetube', rolloutPercent: 10, status: 'draft' }],
  days: [{ date: '2026-11-19', activeUsers: 12, sessions: 40, crashes: 1 }], tickets: [{ id: 't1', subject: 'Help', status: 'open' }], admins: [{ uid: 'a1', email: 'a@x.com', role: 'admin', active: true }],
};

function measure(minRatio) {
  const parse = c => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map(parseFloat); return { r, g, b, a }; };
  const lum = ({ r, g, b }) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const onGradient = el => { for (let e = el; e; e = e.parentElement) { const bi = getComputedStyle(e).backgroundImage; if (bi && bi !== 'none' && !/url\(/.test(bi)) return true; const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a >= 0.99) return false; } return false; };
  const backdrop = el => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 0.99) break; } }
    let base = { r: 255, g: 255, b: 255 };
    if (!layers.length || layers[layers.length - 1].a < 0.99) { const body = parse(getComputedStyle(document.body).backgroundColor); if (body && body.a > 0) base = body; }
    for (let i = layers.length - 1; i >= 0; i -= 1) { const l = layers[i]; base = { r: l.r * l.a + base.r * (1 - l.a), g: l.g * l.a + base.g * (1 - l.a), b: l.b * l.a + base.b * (1 - l.a) }; }
    return base;
  };
  const ratioOf = (el, cs) => { const fg = parse(cs.color); if (!fg) return null; const bg = backdrop(el); const blend = { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) }; const a = lum(blend), b = lum(bg); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05); };
  const visible = el => { const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0) return null; const r = el.getBoundingClientRect(); return r.width < 2 || r.height < 2 ? null : cs; };
  const found = [];
  for (const el of document.querySelectorAll('main *, .sidebar *')) {
    const text = [...el.childNodes].filter(n => n.nodeType === 3 && n.textContent.trim()).map(n => n.textContent.trim()).join(' ');
    if (!text) continue; const cs = visible(el); if (!cs || onGradient(el)) continue;
    const ratio = ratioOf(el, cs); if (ratio !== null && ratio < minRatio) found.push({ selector: `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]}`, text: text.slice(0, 32), ratio: Math.round(ratio * 100) / 100, size: parseFloat(cs.fontSize), bold: parseInt(cs.fontWeight, 10) >= 700 });
  }
  for (const el of document.querySelectorAll('main input:not([type=checkbox]):not([type=radio]):not([type=hidden]), main select, main textarea, main pre')) {
    const cs = visible(el); if (!cs || onGradient(el)) continue;
    const ratio = ratioOf(el, cs); if (ratio !== null && ratio < minRatio) found.push({ selector: `FORM ${el.tagName.toLowerCase()}`, text: String(el.value || el.textContent || '').slice(0, 20), ratio: Math.round(ratio * 100) / 100, size: parseFloat(cs.fontSize), bold: false });
  }
  return found;
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });
let total = 0;
for (const theme of ['dark', 'light']) {
  const context = await browser.newContext({ serviceWorkers: 'block', viewport: { width: 1366, height: 850 } });
  const page = await context.newPage();
  await page.route('**/.netlify/functions/**', route => {
    const fn = new URL(route.request().url()).pathname.split('/').pop();
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(fn === 'admin-session' ? { admin: { uid: 'test-admin-uid', role: 'super_admin', email: 'admin@example.com' } } : DATA) });
  });
  await page.goto(`http://localhost:${PORT}/`); await page.waitForSelector('.sidebar', { state: 'attached' });
  if ((await page.evaluate(() => localStorage.getItem('primeTubeAdminTheme'))) !== theme) { await page.getByLabel(/Switch to (light|dark) theme/).first().click(); await page.waitForTimeout(200); }
  const byKey = new Map();
  for (const { page: name } of ADMIN_MODULES) {
    await page.locator('.sidebar .nav-item', { hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')}\\s*$`) }).first().click({ timeout: 3000 }).catch(() => {});
    await page.waitForTimeout(400);
    for (const item of await page.evaluate(measure, RATIO)) {
      const large = item.size >= 24 || (item.size >= 18.66 && item.bold);
      if (large && item.ratio >= 3) continue; // WCAG large-text minimum is 3:1
      const key = `${item.selector}|${item.text}`; if (!byKey.has(key)) byKey.set(key, { ...item, pages: new Set() }); byKey.get(key).pages.add(name);
    }
  }
  console.log(`\n${theme.toUpperCase()}: ${byKey.size} element(s) below ${RATIO}:1 (large text allowed down to 3:1)`);
  for (const item of [...byKey.values()].sort((a, b) => a.ratio - b.ratio).slice(0, 30)) console.log(`  ${item.ratio}:1  ${item.selector}  "${item.text}"  (${item.pages.size} page${item.pages.size === 1 ? '' : 's'})`);
  total += byKey.size; await context.close();
}
await browser.close(); server.close();
process.exit(total ? 1 : 0);
