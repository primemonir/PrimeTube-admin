# Environment variables & setup

Generated from `process.env.*` usage in `netlify/functions`. Set these only in Netlify → Site configuration → Environment variables (deployment stage). Never commit values.

| Variable | Secret | Purpose | Used in |
|---|---|---|---|
| `ADMIN_UID_ALLOWLIST` | no | Comma-separated Firebase UIDs treated as super_admin (bootstrap). Required. | `firebase-admin.js` |
| `ADMIN_EMAIL_ALLOWLIST` | no | Optional extra bootstrap super-admin emails (Google-verified, comma-separated). `primemonir45@gmail.com` is built into the code. | `firebase-admin.js` |
| `AI_API_KEY` | yes | Provider key for generation. Secret. | `admin-ai-chat.js` |
| `AI_DATA_PROCESSING_APPROVED` | no | Explicit data-processing approval gate for AI features. | `admin-ai-capabilities.js`, `admin-ai-chat.js`, `admin-ai-embeddings.js` |
| `AI_EMBEDDINGS_ENABLED` | no | Enables embeddings / semantic search. Off by default. | `admin-ai-capabilities.js`, `admin-ai-chat.js`, `admin-ai-embeddings.js` |
| `AI_EMBEDDING_API_KEY` | yes | Provider key for embeddings. Secret. | `admin-ai-embeddings.js`, `admin-ai-semantic-search.js` |
| `AI_EMBEDDING_MODEL` | no | Embedding model identifier. | `admin-ai-embeddings.js`, `admin-ai-semantic-search.js` |
| `AI_GENERATION_ENABLED` | no | Enables AI generation endpoints. Off by default. | `admin-ai-chat.js` |
| `ANDROID_APP_CHECK_REQUIRED` | no | Must be `true` for Android endpoints to serve. | `android-config.js`, `android-ingest.js`, `android-notification-ack.js` |
| `ANDROID_FIREBASE_APP_ID` | no | Firebase Android app id checked against the App Check token. | `android-config.js`, `android-ingest.js`, `android-notification-ack.js` |
| `ANDROID_INGESTION_ENABLED` | no | `true` enables all android-* endpoints (otherwise 503). | `admin-diagnostics.js`, `android-config.js`, `android-ingest.js` |
| `AUTOMATION_SCHEDULER_ENABLED` | no | Enables the automation scheduler. Off by default. | `automation-scheduler.mjs` |
| `AUTOMATION_WORKER_ENABLED` | no | Enables the automation worker. Off by default. | `automation-worker.mjs` |
| `FCM_DISPATCH_ENABLED` | no | `true` allows admin FCM dispatch. Off by default. | `admin-diagnostics.js`, `admin-notification-dispatch.js` |
| `FIREBASE_PROJECT_ID` | no | Must equal the pinned Prime Tube project id. | `firebase-admin.js` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | yes | Service-account JSON for Firebase Admin. Secret — Netlify env only, never committed. | `firebase-admin.js` |

## Firestore setup
1. Deploy `firestore.rules` (default-deny for browsers) and `firestore.indexes.json`.
2. Create a **TTL policy** on collection `rateLimits`, field `expireAt` (rate-limit documents expire automatically).
3. Enable App Check (Play Integrity for release builds) before setting `ANDROID_APP_CHECK_REQUIRED=true`.

## Admin repository CI
Workflow `.github/workflows/quality-gates.yml`. To run cross-repository Android contract tests, set repository variable `ANDROID_REPOSITORY` (`owner/name`) and secret `ANDROID_REPO_READ_TOKEN` (read-only). When set, a missing checkout fails the run; when unset those tests are reported as SKIPPED.
