import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DASHBOARD_WIDGETS, DEFAULT_DASHBOARD_LAYOUT, moveDashboardWidget, normalizeDashboardLayout,
} from '../src/lib/dashboard-layout.js';

test('dashboard registry has unique stable widget identifiers', () => {
  const ids = DASHBOARD_WIDGETS.map(widget => widget.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ['metrics', 'usage', 'release', 'activity', 'checklist']);
});

test('layout normalization removes unknown and duplicate identifiers while preserving valid order', () => {
  const layout = normalizeDashboardLayout({
    visible: ['usage', 'usage', 'unknown'],
    order: ['release', 'release', 'unknown'],
    density: 'unexpected',
  });
  assert.deepEqual(layout.visible, ['usage']);
  assert.deepEqual(layout.order, ['release', 'metrics', 'usage', 'activity', 'checklist']);
  assert.equal(layout.density, 'comfortable');
});

test('an intentionally empty visible list remains empty', () => {
  assert.deepEqual(normalizeDashboardLayout({ visible: [], order: [] }).visible, []);
});

test('layout defaults are immutable and contain every registered widget', () => {
  assert.deepEqual([...DEFAULT_DASHBOARD_LAYOUT.visible], DASHBOARD_WIDGETS.map(widget => widget.id));
  assert.equal(Object.isFrozen(DEFAULT_DASHBOARD_LAYOUT), true);
});

test('widget movement swaps only a valid adjacent item', () => {
  assert.deepEqual(moveDashboardWidget(['metrics', 'usage', 'release'], 'usage', -1), ['usage', 'metrics', 'release']);
  assert.deepEqual(moveDashboardWidget(['metrics', 'usage', 'release'], 'usage', 1), ['metrics', 'release', 'usage']);
  assert.deepEqual(moveDashboardWidget(['metrics', 'usage'], 'metrics', -1), ['metrics', 'usage']);
  assert.deepEqual(moveDashboardWidget(['metrics', 'usage'], 'missing', 1), ['metrics', 'usage']);
});
