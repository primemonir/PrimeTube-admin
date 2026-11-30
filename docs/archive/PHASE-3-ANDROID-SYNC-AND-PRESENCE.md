# Phase 3 foundation — Android heartbeat and remote configuration acknowledgement

## Heartbeat ingestion

`POST /.netlify/functions/android-ingest` now accepts `device_register`, `session_start`, and `heartbeat`. It remains fail-closed unless:

- `ANDROID_INGESTION_ENABLED=true`
- `ANDROID_APP_CHECK_REQUIRED=true`
- `ANDROID_FIREBASE_APP_ID` is the Android Firebase App ID
- Firebase Auth bearer token and matching Firebase App Check token verify
- explicit diagnostics consent is true

The minimized event schema remains limited to Android app version, app-scoped random device ID, event ID, push permission, event type and consent. It does not collect IP address, precise location, advertising ID, watch history or raw logs.

Example heartbeat body:

```json
{
  "platform": "android",
  "appVersion": "3.0.1",
  "deviceId": "app_scoped_random_device_id_12345",
  "eventId": "random_unique_event_id_123456",
  "eventType": "heartbeat",
  "consent": true,
  "pushPermission": "granted"
}
```

Send heartbeats approximately once per minute while the app is active; each accepted heartbeat sets a two-minute `onlineUntil` lease. `session_start` increments daily session counters once per user/day. The ingestion quota is 2,000 events per UID per day. Client retries must reuse the same event ID for idempotency.

## Remote config fetch and acknowledgement

1. Android requests `GET /.netlify/functions/android-config?since=<localVersion>` using Firebase Auth and `X-Firebase-AppCheck`.
2. If a newer config exists, validate schema, expiry and mandatory navigation tabs, then apply/persist last-known-good config.
3. Android posts `POST /.netlify/functions/android-remote-ack` with `commandId`, app-scoped `deviceId`, `status: applied|rejected`, `appVersion` and optional bounded rejection reason.
4. The server stores a per-device acknowledgement transactionally and idempotently.

A remote command records the active-device cohort count at publish time. The global state is `pending_android`, `partially_applied`, `confirmed`, `rejected`, or `timed_out`. `confirmed` means every device in the captured 30-day active cohort has acknowledged `applied`; one device acknowledgement is not presented as universal rollout success. Pending or partially applied commands become `timed_out` after 10 minutes in the admin state read; a late valid acknowledgement can still reconcile the state.

## Important integration boundary

No Android source has been changed in this Admin-only phase. Until Firebase Auth, App Check, consent UX, heartbeat scheduling, config fetch and acknowledgement are implemented in the Android app and a compatible build is deployed, online counts remain empty/stale and remote config remains Pending/Unconfirmed. Keep ingestion disabled until the checklist in `PHASE-5-CONFIGURATION-CHECKLIST.md` is complete.

OTA/APK distribution is not activated by this configuration acknowledgement channel. It still requires an uploaded artifact, SHA-256 and signing-certificate verification, a secure distribution URL, client-side update enforcement and a separate release acknowledgement protocol.
