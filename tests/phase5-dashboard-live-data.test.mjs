import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describeLoadError, summarizeAnalytics, summarizeReleases } from '../src/lib/dashboard-data.js';

test('summarizeAnalytics reports unavailable instead of inventing numbers', () => {
  for (const input of [null, {}, { days: [] }, { days: 'x' }, { days: [{ activeUsers: 5 }] }]) {
    assert.deepEqual(summarizeAnalytics(input), { available: false, series: [], latest: null, totals: null });
  }
});

test('summarizeAnalytics sorts by date, drops invalid counts and totals only real values', () => {
  const result = summarizeAnalytics({ days: [
    { date: '2026-11-19', activeUsers: 10, sessions: 30, crashes: 1 },
    { date: '2026-11-18', activeUsers: -4, sessions: null, crashes: 2.5 },
    { date: '2026-11-20T00:00:00Z', activeUsers: 12, sessions: 40, crashes: 0 },
  ] });
  assert.equal(result.available, true);
  assert.deepEqual(result.series.map(day => day.date), ['2026-11-18', '2026-11-19', '2026-11-20']);
  assert.equal(result.series[0].activeUsers, null);
  assert.equal(result.latest.activeUsers, 12);
  assert.deepEqual(result.totals, { sessions: 70, crashes: 1 });
});

test('summarizeReleases picks the newest valid SemVer release and bounds rollout', () => {
  assert.equal(summarizeReleases({ releases: [] }).available, false);
  assert.equal(summarizeReleases(undefined).available, false);
  const result = summarizeReleases({ releases: [{ versionName: 'bad' }, { versionName: '3.1.0', rolloutPercent: 150 }, { versionName: '3.0.0', rolloutPercent: 10 }] });
  assert.equal(result.latest.versionName, '3.1.0');
  assert.equal(result.latest.rolloutPercent, null);
  assert.equal(result.count, 3);
});

test('describeLoadError maps authorization failures to truthful messages', () => {
  assert.match(describeLoadError({ status: 403 }), /role/);
  assert.match(describeLoadError({ status: 401 }), /sign in/i);
  assert.match(describeLoadError(new Error('x')), /Unable/);
});

test('Dashboard consumes the real analytics and releases endpoints without hardcoded versions', async () => {
  const source = await readFile(new URL('../src/views/DashboardWorkspace.jsx', import.meta.url), 'utf8');
  assert.match(source, /admin-analytics/);
  assert.match(source, /admin-releases/);
  assert.doesNotMatch(source, /value="3\.0\.0"/);
  assert.doesNotMatch(source, /EMPTY_TRAFFIC/);
});
