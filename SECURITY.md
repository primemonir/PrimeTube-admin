# Security and privacy rules

1. **Identity:** Firebase Auth UID is the canonical identity. Never authorize by email, display name or matching email strings. Never auto-merge accounts.
2. **Server authorization:** Every privileged Netlify Function verifies a Firebase ID token with revocation checking and checks UID allowlist/active Admin record plus an explicit permission via `requireAdmin`.
3. **Database:** Browser Firestore access is default-deny in `firestore.rules`. Firebase Admin SDK bypasses Rules; server functions must validate every input and permission.
4. **Secrets:** `FIREBASE_SERVICE_ACCOUNT_JSON`, VAPID private keys and other secrets exist only in Netlify server environment. Never commit credentials or expose them through `VITE_*` variables.
5. **Data minimization:** Do not expose raw IP, precise location, advertising IDs, contact lists, private profile fields, tokens or viewing history in Admin APIs.
6. **Diagnostics:** Crash data must be scrubbed at ingestion. The current detail endpoint applies basic output redaction only; it is not a substitute for a trusted ingestion sanitizer.
7. **Audit:** Log privileged actions and sensitive detail reads. Audit metadata must be minimal and must not contain message bodies, tokens, passwords or private data.
8. **Destructive actions:** Privacy export/deletion is queued for approval only. Retention is preview-only. Do not enable automatic deletion until legal basis, legal holds, backup expiry and recovery are approved.
9. **Android:** Never ship Firebase Admin credentials in the Android app. Preserve `app.primetube` and the existing release signing identity.
10. **Verified success:** A remote Android command is not successful until the Android client acknowledges the exact command ID with `applied`.

See `docs/ai/AI-HANDOFF.md` and `docs/phase-4-data-contract.md` before adding endpoints or changing schemas.
