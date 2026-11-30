import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PINNED_FIREBASE_PROJECT_ID, readFirebaseConfig } from '../src/lib/firebase-config.js';

const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');

test('missing Firebase variables are reported by name instead of crashing', () => {
  const result = readFirebaseConfig({});
  assert.equal(result.configured, false);
  assert.deepEqual(result.problems, ['VITE_FIREBASE_API_KEY is missing', 'VITE_FIREBASE_AUTH_DOMAIN is missing', 'VITE_FIREBASE_APP_ID is missing']);
});

test('whitespace-only and non-string values count as missing', () => {
  const result = readFirebaseConfig({ VITE_FIREBASE_API_KEY: '   ', VITE_FIREBASE_AUTH_DOMAIN: 42, VITE_FIREBASE_APP_ID: undefined });
  assert.equal(result.configured, false);
  assert.equal(result.problems.length, 3);
});

test('a complete, correct configuration is accepted and trimmed', () => {
  const result = readFirebaseConfig({ VITE_FIREBASE_API_KEY: ' k ', VITE_FIREBASE_AUTH_DOMAIN: 'prime-tube-bd.firebaseapp.com', VITE_FIREBASE_APP_ID: '1:1:web:x' });
  assert.equal(result.configured, true);
  assert.equal(result.config.apiKey, 'k');
  assert.equal(result.config.projectId, PINNED_FIREBASE_PROJECT_ID);
});

test('a wrong Firebase project id is rejected', () => {
  const result = readFirebaseConfig({ VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_AUTH_DOMAIN: 'a', VITE_FIREBASE_APP_ID: 'b', VITE_FIREBASE_PROJECT_ID: 'other-project' });
  assert.equal(result.configured, false);
  assert.ok(result.problems.some(problem => problem.includes('prime-tube-bd')));
});

test('firebase.js only calls getAuth inside the configured branch and exports a safe null auth', async () => {
  const source = await read('src/lib/firebase.js');
  const before = source.slice(0, source.indexOf('getAuth(app)'));
  assert.match(before, /if \(configured\) \{\s*try \{/);
  assert.match(source, /catch \(error\)/);
  assert.match(source, /export const auth = authInstance;/);
});

test('start-up failures are visible: boot guard script, catch on dynamic import, setup screen lists problems', async () => {
  assert.match(await read('index.html'), /<script src="\/boot-guard\.js"><\/script>/);
  const guard = await read('public/boot-guard.js');
  assert.match(guard, /prime:boot-failed/);
  assert.match(guard, /unhandledrejection/);
  assert.doesNotMatch(guard, /fetch\(|sendBeacon|XMLHttpRequest/, 'diagnostics must stay local');
  assert.match(await read('src/main.jsx'), /\.catch\(error =>[\s\S]*prime:boot-failed/);
  assert.match(await read('src/auth.jsx'), /firebaseProblems\.join/);
});
