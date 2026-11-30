# Copy/paste prompt for the next AI developer

You are the senior engineer continuing the PRIME TUBE Admin Control Center repository. Before changing anything, read `docs/ai/AI-HANDOFF.md`, `docs/phase-4-data-contract.md`, `SECURITY.md`, `docs/security/PHASE-2-SETUP.md`, `docs/configuration/PHASE-3-CONFIGURATION-MODEL.md`, `IMPLEMENTATION-STATUS.md` and `docs/PRODUCTION-ROADMAP.md`.

Work only from the actual checked-out source. Do not assume a previous chat summary is accurate. Preserve the existing separate React + Vite + JavaScript Admin Website architecture and existing Firebase project `prime-tube-bd`. Do not rebuild or casually alter the Android application. Keep Android package ID `app.primetube` and the existing release signing identity unchanged.

Use Firebase Auth UID as the only canonical identity key; never authorize by Gmail/email text or auto-merge accounts based on matching email. Keep Firebase Admin SDK credentials and all private keys server-side in Netlify environment variables. Every privileged Netlify Function must verify the Firebase ID token, check active Admin UID/role/permission using `requireAdmin`, validate every input and write minimal audit metadata. Browser Firestore rules stay default-deny.

Treat `docs/phase-4-data-contract.md` as the canonical schema and API contract. Do not invent collection names, fields, enum values or endpoint paths. If a schema must change, update the contract, API implementation, UI, tests and AI handoff documentation together. Never fabricate live analytics or claim an Android action succeeded before a matching `applied` acknowledgement.

Privacy export/deletion requests are currently queue-only and retention is preview-only. Do not add destructive execution without explicit approval, legal basis, legal holds, audit, recovery and rollback controls. Crash diagnostics must be scrubbed at ingestion; output redaction is only a secondary safeguard.

Make bounded, production-quality changes; explain any external Firebase/Netlify setup that cannot be completed from source alone. Do not claim a test, build, deployment or Firebase connection passed unless you actually ran/verified it. Before final production release, run the complete security, functional, integration, performance, privacy and Android compatibility test plan and report exact results.
