import { createHash } from 'node:crypto';

/** Stable JSON serialization shared by config draft, publish and rollback hash checks. */
export function canonicalJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

export function hashConfig(value) {
  return createHash('sha256').update(canonicalJson(value)).digest('hex');
}
