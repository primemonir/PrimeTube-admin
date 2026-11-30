const VERSION_RE = /^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$/;
const DEVICE_RE = /^[A-Za-z0-9_-]{20,64}$/;
const EVENT_ID_RE = /^[A-Za-z0-9_-]{16,80}$/;
const CONSENT_EPOCH_RE = /^[A-Za-z0-9_-]{16,64}$/;
const PUSH_STATES = new Set(['granted', 'denied', 'default', 'unknown']);

export function parseAndroidIngestBody(rawBody) {
  if (typeof rawBody !== 'string' || rawBody.length === 0 || Buffer.byteLength(rawBody, 'utf8') > 16_384) {
    return { error: 'Request body is missing or too large' };
  }

  let input;
  try { input = JSON.parse(rawBody); }
  catch { return { error: 'Invalid JSON body' }; }

  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Invalid request body' };
  if (input.platform !== 'android') return { error: 'Only Android clients are accepted' };
  if (!VERSION_RE.test(input.appVersion || '')) return { error: 'Invalid appVersion' };
  if (!DEVICE_RE.test(input.deviceId || '')) return { error: 'Invalid app-scoped deviceId' };
  if (!EVENT_ID_RE.test(input.eventId || '')) return { error: 'Invalid eventId' };
  if (!CONSENT_EPOCH_RE.test(input.consentEpoch || '')) return { error: 'Invalid consentEpoch' };
  if (!['device_register', 'session_start', 'heartbeat', 'consent_revoked'].includes(input.eventType)) return { error: 'Unsupported eventType' };
  if (input.eventType === 'consent_revoked' ? input.consent !== false : input.consent !== true) return { error: 'Explicit diagnostics consent state is required' };

  const pushPermission = PUSH_STATES.has(input.pushPermission) ? input.pushPermission : 'unknown';
  return {
    value: {
      platform: 'android',
      appVersion: input.appVersion,
      deviceId: input.deviceId,
      eventId: input.eventId,
      consentEpoch: input.consentEpoch,
      eventType: input.eventType,
      consent: input.consent,
      pushPermission,
    },
  };
}

export function safeUid(value) {
  return typeof value === 'string' && /^[A-Za-z0-9:_-]{1,128}$/.test(value);
}

export function countsTowardAndroidIngestQuota(eventType) {
  return eventType !== 'consent_revoked';
}
