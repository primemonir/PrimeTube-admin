export const DASHBOARD_WIDGETS = Object.freeze([
  Object.freeze({ id: 'metrics', label: 'Key metrics', description: 'Current overview cards' }),
  Object.freeze({ id: 'usage', label: 'Usage overview', description: 'Trusted analytics availability' }),
  Object.freeze({ id: 'release', label: 'Release overview', description: 'Android release readiness' }),
  Object.freeze({ id: 'activity', label: 'Setup & activity', description: 'Verified setup items and notices' }),
  Object.freeze({ id: 'checklist', label: 'Launch checklist', description: 'Pre-production preparation' }),
]);

export const DEFAULT_DASHBOARD_LAYOUT = Object.freeze({
  visible: Object.freeze(DASHBOARD_WIDGETS.map(widget => widget.id)),
  order: Object.freeze(DASHBOARD_WIDGETS.map(widget => widget.id)),
  density: 'comfortable',
});

export function normalizeDashboardLayout(value) {
  const validIds = new Set(DASHBOARD_WIDGETS.map(widget => widget.id));
  const visibleInput = Array.isArray(value?.visible) ? value.visible : [...DEFAULT_DASHBOARD_LAYOUT.visible];
  const orderInput = Array.isArray(value?.order) ? value.order : [...DEFAULT_DASHBOARD_LAYOUT.order];
  const visible = [...new Set(visibleInput.filter(id => validIds.has(id)))];
  const order = [...new Set([...orderInput.filter(id => validIds.has(id)), ...DEFAULT_DASHBOARD_LAYOUT.order])];
  return {
    visible: Array.isArray(value?.visible) ? visible : [...DEFAULT_DASHBOARD_LAYOUT.visible],
    order: order.filter(id => validIds.has(id)),
    density: value?.density === 'compact' ? 'compact' : 'comfortable',
  };
}

export function moveDashboardWidget(order, widgetId, direction) {
  const index = order.indexOf(widgetId);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= order.length) return [...order];
  const next = [...order];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
