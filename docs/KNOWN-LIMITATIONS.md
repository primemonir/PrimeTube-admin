# Known limitations (honest status)

- **Not build-verified:** Vite production build, Gradle compile/lint/unit tests, `npm audit` and `package-lock.json` generation need network access and have not been run in this environment.
- **No emulator/device evidence:** Firestore rules emulator test is skipped; OTA, FCM, Remote Config and DLNA have no real-device verification.
- **Cleartext HTTP:** kept for LAN/user-chosen hosts (DLNA renderers, local WebDAV) because Network Security Config cannot match IP ranges. Google/Firebase/YouTube/GitHub/Netlify hosts are HTTPS-only. An app-level "HTTPS unless private address" policy is future work requiring device tests.
- **Rate limiter fails open** on Firestore errors (availability over lock-out); authentication still applies.
- **Rate limit granularity** is per authenticated uid; unauthenticated traffic relies on Netlify/Google edge protections.
- **AI & automation:** provider adapters exist but no provider credentials are configured; semantic search has no UI by design until `AI_*` gates are enabled; automation events are recorded only (no dispatch).
- **Backup & Recovery** has a runbook, no real backup (see BACKUP-RESTORE-RUNBOOK.md).
- **`newPlayer` flag** has no second player engine behind it.
- Signing-key password rotation and GitHub secrets are deployment-stage tasks.

## Browser smoke test caveats (`npm run test:e2e`)
- Firebase is replaced by local stubs and the backend by canned JSON; it proves the UI opens, navigates and survives interaction, **not** that real Firebase/Netlify responses render correctly.
- It has been run only against an esbuild bundle of the real source (icons/charts stubbed because `npm install` was unavailable); it has **not** yet been run against a real `vite build` output.
- Button exercise clicks the first 12 enabled buttons per page and skips sign-out/lock; it does not assert the outcome of each action.
- Admin connection to the Android app only activates in the app's `githubRelease` build (not debug/nightly/FOSS) and only for the hard-coded host `AdminBridgePolicy.ALLOWED_HOST`.

## Content-Security-Policy and Google sign-in
`script-src` allows `'self'` plus `https://apis.google.com` because Firebase Auth's `signInWithPopup` loads `apis.google.com/js/api.js`. This was derived from SDK behaviour reports, **not verified with a live sign-in** (needs a deployed site + real Firebase project). After the first deploy, sign in once and check the browser console for CSP violations; if any remain, add only the specific host named in the violation message.

## Accessibility audit scope (`npm run audit:contrast`)
Measures text/form-control contrast on all 31 pages in both themes (sample data, desktop width). It skips text over gradient backgrounds, does not evaluate hover/focus/disabled states, charts or images, and does not replace a screen-reader/keyboard review. Last run (esbuild bundle with icon/chart stubs): 0 elements below 4.5:1 in dark and light.

## Mobile audit scope (`npm run audit:mobile`)
Checks overflow, clipped text, input font size (iOS zoom), dock overlap, touch-target and tiny-text counts at 320–412 px portrait and 740×360 landscape with canned data (including 70-character unbroken IDs) in an emulated touch Chromium. It does **not** test real iOS Safari/Android Chrome rendering, on-screen keyboards, landscape or foldables. Wide tables become label/value cards below 760 px through `src/lib/responsive-tables.js`, which adds attributes to rendered tables after React renders.

## Email-based super-admin bootstrap
`primemonir45@gmail.com` (and any `ADMIN_EMAIL_ALLOWLIST` entries) become `super_admin` when the Firebase ID token has `email_verified === true`, sign-in provider `google.com` and an exact (case-insensitive) match. This is weaker than a UID (a Google account's email can in theory change or be recovered by someone else) — add the UID to `ADMIN_UID_ALLOWLIST` and keep Google 2-step verification on. The built-in address lives in `security-policy.js` (`BUILT_IN_SUPER_ADMIN_EMAILS`); removing it needs a code change. A disabled `admins/{uid}` record still blocks access.
