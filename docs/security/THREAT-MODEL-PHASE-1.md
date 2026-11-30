# PRIME TUBE Admin — Phase 1 Threat Model

Date: 2026-11-18
Status: Source-level threat model; runtime verification pending.

## System boundary

- Browser client: React/Vite application, Firebase Web Authentication and same-origin API requests.
- Backend: Netlify Functions using Firebase Admin SDK.
- Data: Firestore collections managed by server-side code; Firestore browser rules are default-deny.
- Android client: separate application (`app.primetube`); integration samples and contracts are not proof of a deployed client.
- External trust providers: Google/Firebase Authentication, Firebase App Check, FCM and Netlify hosting/functions.

## Assets

1. Firebase Service Account private key and server environment variables.
2. Administrator identity, role and permission records.
3. User/device/session metadata.
4. Remote command/configuration and FCM delivery records.
5. AI recommendation evidence and human approval records.
6. Audit history and release artifact metadata.
7. Privacy/consent records and support data.

## Trust boundaries

- Browser to Netlify Function: untrusted request; require verified Firebase ID token, server-side role and explicit permission.
- Netlify Function to Firestore: privileged Admin SDK boundary; Admin SDK bypasses Firestore Rules.
- Android client to ingestion/acknowledgement endpoints: untrusted client; require Firebase Auth, App Check, exact app identity, consent, bounded payload and idempotency.
- AI recommendation to privileged workflow: untrusted proposal; must be validated and approved by a human with sufficient permission.
- External release URL to server: untrusted metadata; never fetch arbitrary URLs without a dedicated SSRF-safe fetch design.

## Threat scenarios and controls

| Threat | Existing / Phase 1 control | Residual requirement |
|---|---|---|
| Stolen administrator ID token | Revocation-aware Firebase token verification; active UID/RBAC check | MFA, reauthentication for sensitive operations, session anomaly monitoring |
| Unauthorized administrator UID | UID allowlist / active admin record | Remove bootstrap super-admin allowlist after explicit role provisioning |
| Firestore authorization outage | Phase 1 fail-closed 503 on admin record lookup failure | Firebase Emulator and live outage tests |
| Over-privileged role | Explicit permission matrix; high-impact permissions not granted to ordinary roles | Formal operation-by-operation RBAC review |
| Service-account misconfiguration | Phase 1 validates type, project binding, service-account email shape and PEM markers | Least-privilege IAM review and key rotation procedure |
| Credential leakage in audit metadata | Phase 1 recursive bounded redaction | Review endpoint-specific logging and exported logs |
| Browser direct Firestore access | Firestore rules default-deny | Verify deployed rules and emulator tests |
| Malformed / oversized requests | Existing bounded parsers and endpoint validation | Centralize every endpoint parser and test all boundaries |
| Replay / duplicate requests | Existing idempotency in selected workflows | Consistent idempotency policy for all mutating endpoints |
| Android client spoofing | Auth + App Check + configured app ID on Android endpoints | Register Android app, verify Play Integrity/App Check and test real device |
| AI prompt manipulation / unsafe proposal | Proposal schema, evidence window, expiry, human approval; no generic auto-execution | Provider/model controls, prompt-injection testing, data access isolation |
| SSRF through release URL | Current URL validator rejects non-HTTPS, credentials, literal IP and common local names | DNS resolution/rebinding protection and egress allowlisting before any server fetch |
| Supply-chain compromise | Dependency manifest and CI workflow | Lockfile, automated dependency audit, signed artifact provenance |
| Data loss / destructive operation | Some workflows are preview/approval-only | Backup, restore drill, legal hold and recovery verification |

## Required security principles

- Deny by default.
- Least privilege for humans, services and bots.
- Authenticate and authorize every privileged backend request.
- Validate all input at the server boundary.
- Minimize collected and logged personal data.
- Use idempotency and bounded retries.
- Keep provider acceptance distinct from client delivery.
- Keep backend publication distinct from Android application.
- Require explicit human approval for privileged/destructive AI or automation actions.
- Log security-relevant decisions without logging secrets or message bodies.
- Maintain tested backup and incident response procedures.

## Out of scope for source-only Phase 1

No penetration test, Firebase Emulator run, live IAM review, live rules deployment, FCM provider test, Android APK build, production browser test, backup restore drill or external security certification was performed. These must remain visible as unverified gates.
