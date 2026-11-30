# Phase 5 — Android ingestion configuration and release gate

This checklist is deliberately fail-closed. The ingestion endpoint returns `503` unless all required server-side gates are configured. Do not enable ingestion merely to make the dashboard appear populated.

## Netlify environment variables

Set these in the Netlify site environment, then redeploy functions:

| Variable | Value / rule | Secret? |
|---|---|---|
| `ANDROID_INGESTION_ENABLED` | Keep `false` until all gates below pass; set `true` only for a controlled rollout | No |
| `ANDROID_APP_CHECK_REQUIRED` | Must be `true` | No |
| `ANDROID_FIREBASE_APP_ID` | Exact Firebase **Android** App ID from Project settings → Your apps; not the Web App ID and not the package name | No |
| `FIREBASE_PROJECT_ID` | `prime-tube-bd` | No |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Least-privilege service-account JSON, entered only in Netlify's secret UI | **Yes** |

Never commit service-account JSON, private keys, signing credentials, or real tokens. Do not paste them into ChatGPT or issue trackers.

## Firebase / Android prerequisites

1. Register the existing Android application in the existing Firebase project using package `app.primetube`. Do not create a second Firebase project.
2. Confirm the actual Android Firebase App ID and download the matching `google-services.json` through the Firebase Console. Do not use the Web App's ID.
3. Integrate Firebase Authentication and Firebase App Check in the Android app. Use Play Integrity for the Play-distributed build; test debug builds with the Firebase App Check debug provider only in controlled development environments.
4. Add a clear, revocable diagnostics-consent flow. No telemetry is sent before consent. The server also rejects any event without `consent: true`.
5. Use Firebase Auth ID tokens and App Check tokens from the same Firebase project. Never embed service-account credentials in the APK.
6. Confirm the app sends only the minimized schema in `PHASE-5-ANDROID-INGESTION.md`. No watch history, search terms, precise location, advertising ID, email, phone, raw logs, or arbitrary metadata.
7. Verify opt-out stops future events and document how existing telemetry is retained/deleted under the privacy policy.

## Firestore TTL policies

Create TTL policies in Firestore → Time-to-live for the `expiresAt` field on each collection:

- `ingestionEvents` — 7 days
- `ingestionQuotas` — 2 days
- `analyticsDailyUsers` — 400 days

TTL deletion is asynchronous, not immediate. Confirm the policies show enabled before rollout. Do not add TTL to `devices`, `users`, or `analyticsDaily` without a separately approved retention design.

## IAM and server requirements

- The Netlify service account must have only the Firebase Auth token verification / user lookup permissions and Firestore access required by the deployed functions. Do not grant Owner or Editor as a shortcut.
- Firestore Rules do not protect Admin SDK calls. The function must continue to verify Firebase Auth, App Check, app ID, consent, event schema, idempotency, and quota server-side.
- Add a managed edge/WAF rate limit before broad public rollout. The current quota is per Firebase UID and does not stop distributed abuse across many accounts.
- Monitor 401, 429, 5xx and ingestion volume. Keep ingestion disabled if App Check, auth, or quota signals are abnormal.

## Controlled verification sequence

1. Deploy with `ANDROID_INGESTION_ENABLED=false`; verify the endpoint returns 503.
2. Verify missing/invalid Auth and App Check tokens are rejected in a non-production Firebase test environment.
3. Verify a valid token from the wrong Firebase Android app ID is rejected.
4. Verify invalid schema, missing consent, oversized bodies, and unsupported event types are rejected.
5. Verify duplicate `eventId` does not increment counters twice; verify quota stops at 200 events per UID/day.
6. Verify only expected fields are written to `devices`, `users`, `analyticsDaily`, `analyticsDailyUsers`, `ingestionEvents`, and `ingestionQuotas`.
7. Verify TTL policies, opt-out, and app uninstall/reinstall behavior.
8. Run a small internal rollout, inspect logs and Firestore writes, then gradually increase exposure.

## Current status

Backend ingestion endpoint and schema validation are implemented in this repository. The Android app is **not yet integrated** in the supplied source tree, and the Firebase Android app registration, Android App ID, service account, Netlify variables, and TTL policies have not been confirmed. Therefore ingestion must remain disabled and Phase 5 is not production-complete.
