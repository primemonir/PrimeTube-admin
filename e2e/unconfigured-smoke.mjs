#!/usr/bin/env node
/**
 * Regression test for the "black screen after deploy" failure: a build WITHOUT Firebase env values
 * must show the setup screen with the missing variable names, never a blank page.
 *   E2E_UNCONFIGURED=1 npm run build:e2e && npm run test:e2e:unconfigured
 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { chromium } from 'playwright';

const DIST = resolve(process.env.E2E_DIST || 'dist-e2e-unconfigured');
const PORT = Number(process.env.E2E_PORT || 4330);
if (!existsSync(join(DIST, 'index.html'))) { console.error(`Missing ${DIST}. Run "E2E_UNCONFIGURED=1 npm run build:e2e" first.`); process.exit(2); }
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let file = normalize(join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname)));
  if (!file.startsWith(DIST) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  res.setHeader('Content-Type', TYPES[extname(file)] || 'application/octet-stream'); res.end(readFileSync(file));
}).listen(PORT);

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await (await browser.newContext({ serviceWorkers: 'block' })).newPage();
const errors = []; page.on('pageerror', error => errors.push(error.message));
await page.goto(`http://localhost:${PORT}/`);
await page.waitForSelector('.auth-card', { timeout: 10000 }).catch(() => {});
const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
const results = [
  ['setup screen is shown instead of a blank page', /Firebase setup required/.test(text)],
  ['missing variable names are listed', /VITE_FIREBASE_API_KEY is missing/.test(text) && /VITE_FIREBASE_APP_ID is missing/.test(text)],
  ['tells the admin that a NEW deploy is required', /NEW deploy/.test(text)],
  ['no uncaught errors during start-up', errors.length === 0],
];
for (const [name, ok] of results) console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
await browser.close(); server.close();
process.exit(results.every(([, ok]) => ok) ? 0 : 1);
