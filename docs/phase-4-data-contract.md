# Phase 4 — Canonical Data & API Contract

**Contract version:** `phase4-v1`  
**Firebase project:** `prime-tube-bd`  
**Runtime:** Netlify Functions (Node.js ESM) + Firebase Admin SDK  
**Identity key:** Firebase Authentication UID. Never use email as a primary key or authorization key.

This document is normative for this repository. If implementation and this contract differ, stop and reconcile them before adding features; do not silently invent field names.

## 1. Trust and data flow

1. Browser signs in with Firebase Authentication and obtains an ID token.
2. Browser sends `Authorization: Bearer <Firebase ID token>` to a same-origin Netlify Function.
3. Function verifies token with revocation checking, resolves `admins/{uid}` and `ADMIN_UID_ALLOWLIST`, then checks a named server-side permission.
4. Function accesses Firestore using Firebase Admin SDK. Browser Firestore access remains denied by `firestore.rules`.
5. Mutations write an audit event with actor Firebase UID, action, target and bounded metadata.

Frontend route guards are UX only. Firestore Admin SDK bypasses Firestore Rules; every function must call `requireAdmin` before touching protected data. Do not add client-side direct access to admin collections.

## 2. Collections and exact document shapes

All timestamps are Firestore `Timestamp` values written with `FieldValue.serverTimestamp()` unless explicitly noted.

### `admins/{firebaseUid}`
- `active`: boolean
- `role`: `super_admin | admin | operator | support | viewer`
- `createdAt`, `updatedAt`: Timestamp
- `createdBy`: Firebase UID

### `users/{firebaseUid}`
- `displayName`: string, optional, max 100
- `status`: `active | disabled | pending`
- `createdAt`, `lastSeenAt`, `updatedAt`: Timestamp, optional
- `appVersion`: string, optional, max 32
- `updatedBy`: Firebase UID, optional
- Email, phone, auth tokens and private profile fields are not part of list responses.

### `devices/{deviceId}`
- `uid`: Firebase UID
- `platform`: `android | ios | web`
- `appVersion`: string, max 32
- `lastSeenAt`: Timestamp
- `pushPermission`: `granted | denied | default | unknown`
- `installationState`: `installed | uninstalled | unknown`
- `deviceId` must be random, app-scoped and not a hardware/advertising ID. Never store raw IP or precise location for this dashboard contract.

### `analyticsDaily/{YYYY-MM-DD}`
- `date`: ISO `YYYY-MM-DD` string
- `activeUsers`, `newUsers`, `sessions`, `crashes`, `anrs`: non-negative safe integers
- Optional `appVersionCounts`: bounded map of app version to non-negative integer
- Daily aggregate only. No raw IP, user watch history or precise location.

### `crashReports/{reportId}`
- `uid`: Firebase UID, optional for anonymous diagnostics
- `appVersion`: string, max 32
- `type`: `crash | anr | error`
- `summary`: string, max 500
- `diagnostic`: optional sanitized diagnostic string, max 12,000
- `status`: `new | investigating | resolved | ignored`
- `createdAt`, `updatedAt`: Timestamp
- Diagnostics must be scrubbed for access tokens, passwords, email/phone, raw IP, and other secrets before ingestion. Do not upload arbitrary logcat dumps.

### `supportTickets/{ticketId}`
- `uid`: Firebase UID
- `category`: string, max 40
- `subject`: string, max 160
- `status`: `open | in_progress | resolved | closed`
- `priority`: `low | normal | high | urgent`
- `createdAt`, `updatedAt`, `closedAt`: Timestamp (closedAt only when closed)
- `supportTickets/{ticketId}/messages/{messageId}`: `authorType: user|admin`, `authorUid`, `body` (1–5000 chars), `createdAt`. Message reads and replies are access-logged. Never put message bodies into audit metadata.

### `privacyRequests/{requestId}`
- `uid`: Firebase UID
- `type`: `export | deletion`
- `status`: currently `pending_approval` only
- `requestedBy`: Admin Firebase UID
- `createdAt`: Timestamp
- `policyVersion`: `phase4-v1`
- This endpoint queues and audits a request only. It does not export or erase data. A separately reviewed, approval-gated fulfilment workflow is required.

### `auditLogs/{logId}`
- `actorUid`: Admin Firebase UID
- `action`: bounded action string
- `target`: document/request ID or null
- `outcome`: `success | failure`
- `metadata`: minimal non-secret object; never message body, token, password, service-account field, raw IP or private profile
- `createdAt`: Timestamp

## 3. Netlify Function API catalogue

All endpoints are same-origin under `/.netlify/functions/`. All require a valid Firebase ID token unless noted. JSON responses are `Cache-Control: no-store`.

| Function | Method | Permission | Request | Response / effect |
|---|---|---|---|---|
| `admin-session` | GET | `dashboard:read` | none | verified Admin projection |
| `admin-analytics` | GET | `analytics:read` | `period=7d\|30d\|90d` | up to 90 daily aggregate rows |
| `admin-users` | GET | `users:read` | `limit=1..50` | minimized user directory |
| `admin-user-action` | PATCH | `users:write` | `{uid,status}` where status is `active\|disabled` | updates Firebase Auth disabled state and user profile; self-disable blocked |
| `admin-devices` | GET | `devices:read` | `limit=1..50` | minimized app-scoped device inventory |
| `admin-crashes` | GET | `crashes:read` | `limit=1..50` | crash/ANR metadata only |
| `admin-crash-detail` | GET | `crashes:detail` | `?id=reportId` | bounded diagnostic detail; view audited |
| `admin-crash-detail` | PATCH | `crashes:write` | `{id,status}` | updates report status and audits |
| `admin-support` | GET | `support:read` | `limit=1..50` | ticket metadata only |
| `admin-support` | PATCH | `support:write` | `{id,status}` | updates ticket status and atomically writes audit event |
| `admin-support-detail` | GET | `support:detail` | `?id=ticketId` | ticket + max 100 messages; view audited |
| `admin-support-detail` | POST | `support:write` | `{id,message}` max 5000 chars | appends admin reply + audit event in Firestore batch |
| `admin-privacy` | GET | `privacy:read` | none | latest 50 privacy request metadata rows |
| `admin-privacy` | POST | `privacy:request` | `{uid,type:export\|deletion}` | queues `pending_approval`; no export/deletion performed |
| `admin-retention-preview` | GET | `retention:preview` | none | candidate counts only; never deletes |
| `admin-audit` | GET | `audit:read` | `limit=1..100` | recent audit events |
| `android-ingest` | POST | Firebase user Auth + Firebase App Check (not Admin RBAC) | consented minimized Android event | gated device registration/session ingestion; disabled until explicit server flags and App Check App ID are configured |

### Error behavior
- `400`: invalid JSON or validation failure
- `401`: missing, invalid or expired/revoked ID token
- `403`: UID not allowlisted, Admin disabled, invalid role or missing permission
- `404`: requested record does not exist
- `405`: unsupported method
- `409`: conflict such as self-disable
- `500`: generic error; never return stack traces, credentials or Firestore internals

## 4. Role permissions

Permission checks are centralized in `netlify/functions/lib/firebase-admin.js`. `super_admin` receives `*`. `admin` receives the full operational permission set. `operator` receives operational read/write permissions explicitly listed in that file. `support` is limited to support operations and relevant read views. `viewer` is read-only. When changing this matrix, update the AI handoff and security docs in the same change.

## 5. Retention and privacy boundary

Current proposed policy (not legal advice; must be approved against the actual privacy notice and applicable law before production): analytics aggregates 13 months; device last-seen 90 days; crash diagnostics 90 days; closed support tickets 24 months; audit logs 12 months. `admin-retention-preview` only counts candidate records (max 500 per collection per run). It does not delete. Do not implement automated deletion until legal basis, legal holds, backup expiry, user notification, approvals and recovery procedures are signed off.

Privacy requests are queued only. Export and deletion fulfilment are intentionally not implied by the API response.

## 6. Android ingestion boundary

The Android ingestion gateway is implemented at `netlify/functions/android-ingest.js` but is disabled by default. It requires Firebase user Auth, verified App Check with exact Android App ID match, explicit consent, idempotency and a per-UID daily quota. The Android source snapshot supplied for this project had no Firebase SDK/config integration. Phase 5 must add the smallest compatible integration without changing package ID `app.primetube`, existing features, or release signing identity. Android clients must never receive Firebase Admin credentials. The gateway accepts only `device_register` and `session_start`; it does not accept crash logs, watch history, precise location or arbitrary metadata. Firestore TTL policies for ingestion collections must be configured before enabling it. Device writes and analytics aggregates must be created by a trusted ingestion service with App Check / authentication, schema validation, rate limiting, idempotency and abuse controls.
