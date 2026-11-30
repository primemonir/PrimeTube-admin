function flattenConfig(obj, prefix = '') {
  const result = {};
  if (!obj || typeof obj !== 'object') return result;
  for (const [key, value] of Object.entries(obj)) {
    if (key === 'history') continue;
    const path = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenConfig(value, path));
    } else {
      result[path] = JSON.stringify(value);
    }
  }
  return result;
}

export function computeConfigDiff(baselineConfig, draftConfig) {
  const left = flattenConfig(baselineConfig || {});
  const right = flattenConfig(draftConfig || {});
  const keys = Array.from(new Set([...Object.keys(left), ...Object.keys(right)])).sort();
  const changes = [];
  for (const key of keys) {
    const oldVal = left[key];
    const newVal = right[key];
    if (oldVal !== newVal) {
      changes.push({
        path: key,
        oldValue: oldVal === undefined ? '(unset)' : oldVal,
        newValue: newVal === undefined ? '(removed)' : newVal,
        kind: oldVal === undefined ? 'added' : newVal === undefined ? 'removed' : 'modified',
      });
    }
  }
  return changes;
}
