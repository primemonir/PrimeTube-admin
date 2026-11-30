# Phase 2 — Authentication & Security Backend

Firebase project: `prime-tube-bd` (existing project; do not create another).

## Identity model
- Firebase Auth UID is the canonical internal principal.
- Google provider identity is the Google OIDC issuer + `sub` managed by Firebase Auth.
- Email, display name and avatar are mutable profile metadata only; never use email as an authorization key.
- Never auto-merge accounts because their email strings match. Account linking/recovery requires fresh proof of control of the existing account, proof of the new credential, explicit confirmation and an audit event.

## Firebase Console
1. Open Authentication → Sign-in method and enable Google.
2. Add the production Netlify domain (and local development domain when needed) under Authentication → Settings → Authorized domains.
3. Keep the existing Firebase project and Web App. Do not create a replacement project.
4. Use the Web App config values in Netlify environment variables: `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID=prime-tube-bd`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MESSAGING_SENDER_ID`.

## Netlify environment variables
- `FIREBASE_PROJECT_ID=prime-tube-bd`
- `FIREBASE_SERVICE_ACCOUNT_JSON` = complete service-account JSON for this project, server-side only.
- `ADMIN_UID_ALLOWLIST` = comma-separated Firebase Auth UIDs. Do not put email addresses here.

Never prefix server secrets with `VITE_`. Never commit service-account JSON. Rotate credentials immediately if exposed.

## Bootstrap first administrator
1. Sign in once through the deployed Google sign-in screen.
2. Obtain the Firebase Auth UID from Firebase Console → Authentication → Users.
3. Add that UID to Netlify `ADMIN_UID_ALLOWLIST` and redeploy functions.
4. An allowlisted UID receives the bootstrap `super_admin` role. Remove bootstrap UIDs from the environment only after assigning explicit active role documents through a trusted administrative process.

## Firestore
Deploy the repository root `firestore.rules` file as the initial default-deny rules. `admins/{uid}` and `auditLogs/{id}` are server-only; all client access is denied. Admin SDK calls bypass Firestore Rules and are protected by server-side token verification and UID/role checks.

## Endpoints
- `GET /.netlify/functions/admin-session` — verifies Firebase ID token, UID allowlist and role.
- `GET /.netlify/functions/admin-audit?limit=50` — audit read permission required.

## Current boundaries
This is the Phase 2 foundation, not a completed production deployment. No administrator UID, service account, or Netlify environment values have been supplied/configured yet. Do not claim that sign-in or backend access is live until those values are configured in the respective consoles.

## Initial Firestore document shape
`admins/{firebaseUid}` (server-only):
- `active`: boolean
- `role`: one of `super_admin`, `admin`, `operator`, `support`, `viewer`
- `createdAt`, `updatedAt`: server timestamps
- `createdBy`: Firebase UID of the granting administrator

`auditLogs/{autoId}` (server-only, append-only by application convention):
- `actorUid`, `action`, `target`, `outcome`, `metadata`, `createdAt`

Do not store credentials, ID tokens, service-account keys, or unnecessary personal data in audit metadata.
