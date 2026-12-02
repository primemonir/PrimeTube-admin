/**
 * Same-origin authenticated client for Netlify Admin Functions.
 * Keep endpoint names and payload contracts in docs/phase-4-data-contract.md.
 * This module contains no Firebase Admin credentials and must remain browser-safe.
 */
export class AdminApiError extends Error {
  constructor(message, status, payload = {}) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.payload = payload;
  }
}

export async function callAdminFunction(user, functionName, { method = 'GET', query, body, signal } = {}) {
  if (!user || typeof user.getIdToken !== 'function') throw new AdminApiError('Administrator session is unavailable', 401);
  if (typeof functionName !== 'string' || !/^[a-z0-9-]{1,80}$/.test(functionName)) throw new AdminApiError('Invalid function name', 400);
  const token = await user.getIdToken();
  const url = new URL(`/.netlify/functions/${functionName}`, window.location.origin);
  if (query && typeof query === 'object') {
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }
  const headers = { Authorization: `Bearer ${token}` };
  if (method !== 'GET') {
    // Replay protection: the server verifies a single-use nonce + timestamp.
    headers['X-Request-Nonce'] = typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    headers['X-Request-Timestamp'] = String(Date.now());
  }
  const options = { method, headers, cache: 'no-store', signal };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  const response = await fetch(url.pathname + url.search, options);
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new AdminApiError(payload.error || `Request failed (${response.status})`, response.status, payload);
  return payload;
}
