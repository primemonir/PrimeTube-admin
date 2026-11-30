const SENSITIVE_KEY = /(?:password|secret|token|authorization|cookie|private.?key|api.?key|email|phone|message.?body|raw.?body)/i;

export const MAX_BEARER_TOKEN_LENGTH = 8192;

/** Extract only a bounded, structurally valid JWT bearer token. */
export function extractBearerToken(headers = {}) {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return null;
  const header = headers.authorization ?? headers.Authorization;
  if (typeof header !== 'string' || header.length > MAX_BEARER_TOKEN_LENGTH + 7) return null;
  const match = header.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i);
  if (!match || match[1].length > MAX_BEARER_TOKEN_LENGTH) return null;
  return match[1];
}

export const API_SECURITY_HEADERS = Object.freeze({
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-site',
  'Vary': 'Authorization',
});

export function normalizeAdminUidAllowlist(raw) {
  if (typeof raw !== 'string') return [];
  return [...new Set(raw.split(',').map(value => value.trim()).filter(value => /^[A-Za-z0-9:_-]{1,128}$/.test(value)))];
}

/**
 * Bootstrap super-admin accounts identified by a Google-verified email address.
 * The UID allowlist stays the preferred mechanism; this exists so the first admin can sign in
 * before anyone knows their Firebase UID. Extra addresses can be added with ADMIN_EMAIL_ALLOWLIST.
 */
export const BUILT_IN_SUPER_ADMIN_EMAILS = Object.freeze(['primemonir45@gmail.com']);

const EMAIL_PATTERN = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/;

export function normalizeAdminEmailAllowlist(raw, builtIn = BUILT_IN_SUPER_ADMIN_EMAILS) {
  const configured = typeof raw === 'string' ? raw.split(',') : [];
  const emails = [...builtIn, ...configured].map(value => String(value).trim().toLowerCase()).filter(value => EMAIL_PATTERN.test(value));
  return [...new Set(emails)].slice(0, 20);
}

/** Exact, case-insensitive match; requires a Google sign-in and an email Google has verified. */
export function isAllowlistedAdminEmail(decodedToken, allowlist) {
  if (!decodedToken || typeof decodedToken.email !== 'string' || !Array.isArray(allowlist)) return false;
  if (decodedToken.email_verified !== true) return false;
  if (decodedToken.firebase?.sign_in_provider !== 'google.com') return false;
  return allowlist.includes(decodedToken.email.trim().toLowerCase());
}

export function hasPermission(role, permission, permissionMap) {
  if (typeof role !== 'string' || typeof permission !== 'string' || !permissionMap || typeof permissionMap !== 'object') return false;
  const grants = permissionMap[role];
  return Array.isArray(grants) && (grants.includes('*') || grants.includes(permission));
}

export function validateServiceAccountShape(value, expectedProjectId) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Firebase service account JSON must be an object');
  }
  if (value.type !== 'service_account') throw new Error('Firebase credentials must be a service account');
  if (typeof expectedProjectId !== 'string' || !expectedProjectId.trim() || value.project_id !== expectedProjectId) {
    throw new Error('Firebase service account project does not match configured project');
  }
  if (typeof value.client_email !== 'string' || !/^[^@\s]+@[^@\s]+\.iam\.gserviceaccount\.com$/.test(value.client_email)) {
    throw new Error('Firebase service account client_email is invalid');
  }
  if (typeof value.private_key !== 'string' ||
      !value.private_key.includes('-----BEGIN PRIVATE KEY-----') ||
      !value.private_key.includes('-----END PRIVATE KEY-----')) {
    throw new Error('Firebase service account private_key is invalid');
  }
  return value;
}

export function sanitizeAuditMetadata(input, depth = 0) {
  if (input === null || input === undefined) return null;
  if (typeof input === 'string') return input.slice(0, 300);
  if (typeof input === 'number') return Number.isFinite(input) ? input : null;
  if (typeof input === 'boolean') return input;
  if (depth >= 4) return '[depth-limited]';
  if (Array.isArray(input)) return input.slice(0, 20).map(value => sanitizeAuditMetadata(value, depth + 1));
  if (typeof input !== 'object') return String(input).slice(0, 100);
  const output = {};
  for (const [key, value] of Object.entries(input).slice(0, 30)) {
    const safeKey = String(key).slice(0, 80);
    output[safeKey] = SENSITIVE_KEY.test(safeKey) ? '[REDACTED]' : sanitizeAuditMetadata(value, depth + 1);
  }
  return output;
}

export function jsonResponse(statusCode, payload, headers = {}) {
  return {
    statusCode,
    headers: { ...API_SECURITY_HEADERS, ...headers },
    body: JSON.stringify(payload),
  };
}
