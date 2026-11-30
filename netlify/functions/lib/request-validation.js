import { isIP } from 'node:net';

export function parseJsonBody(event, maxBytes = 16 * 1024) {
  const raw = event.body || '';
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) return { error: 'Request body is too large' };
  try {
    const value = JSON.parse(raw || '{}');
    if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Request body must be a JSON object' };
    return { value };
  } catch {
    return { error: 'Request body must be valid JSON' };
  }
}

export function isSafeHttpsUrl(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password) return false;
    if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
    if (isIP(host.replace(/^\[|\]$/g, '')) !== 0) return false;
    if (host.startsWith('127.') || host === '::1' || host === '0.0.0.0' || host.startsWith('10.') || host.startsWith('192.168.') || host.startsWith('169.254.')) return false;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
    if (parsed.port && parsed.port !== '443') return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Throwing variant for handlers that already wrap parsing in try/catch.
 * Enforces a UTF-8 byte limit and requires a JSON object (not null/array/scalar).
 */
export function parseBoundedJson(event, maxBytes = 16 * 1024) {
  const raw = typeof event?.body === 'string' ? event.body : '';
  if (Buffer.byteLength(raw, 'utf8') > maxBytes) throw new Error('Request body is too large');
  const value = JSON.parse(raw || '{}');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Request body must be a JSON object');
  return value;
}
