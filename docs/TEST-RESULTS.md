# Test results (final Admin source; run in a no-network environment)

| Check | Command | Result |
|---|---|---|
| Unit/contract/security tests — Admin repo **alone** (how it is delivered) | `node --test` | 256 tests: **232 passed, 0 failed, 24 skipped** (23 Android-contract tests need the separate Android repo; 1 needs the Firebase Emulator). Skipped ≠ passed. |
| Same, with the Android repo beside it | `node --test` | 256 tests: 255 passed, 0 failed, 1 skipped (Emulator) |
| Fail-closed mode | `REQUIRE_ANDROID_SOURCE=true node --test` | A missing Android checkout fails the run by design |
| JS syntax + import resolution | `npm run lint` | 79 modules OK; 160 files: relative imports resolve, named exports exist, bare imports declared |
| JSX parse / undefined identifiers / unused code / hook order | TypeScript-based scripts | 26 JSX files: 0 syntax errors, 0 undefined identifiers, 0 unused locals/imports, 0 hook-order violations |
| Browser smoke test (real UI; Firebase stubbed, backend mocked) | `npm run test:e2e` against an esbuild bundle | **19/19 passed**: all 31 pages open on desktop (empty + sample data) and mobile (☰ menu); ~950 clicks/inputs with 0 runtime errors; menu, dock, search, Ctrl+K palette (+Enter), theme persistence, profile menu, sign-out and lock verified |
| Contrast audit (both themes, all pages) | `npm run audit:contrast` | **0 elements below 4.5:1** (large text ≥3:1) in dark and light |
| Unconfigured build (no `VITE_FIREBASE_*`) | `E2E_UNCONFIGURED=1 npm run build:e2e && npm run test:e2e:unconfigured` | **4/4 passed**: shows the setup screen with missing variable names instead of a black page (old code reproduced the black screen) |
| Mobile audit (320×656, 360×738, 390×800, 412×844 and landscape 740×360; all 31 pages; 70-character unbroken IDs in the data) | `npm run audit:mobile` | **0 failures** and 0 findings: no horizontal overflow, no clipped text, no zoom-triggering inputs, no content under the dock, 0 touch targets under 40 px, 0 text under 11 px |
| Sign-in / setup / access-denied screens at 320×568 and 390×844 | ad-hoc browser check | fit without horizontal overflow or vertical scrolling after the card-padding fix |
| Error boundary | ad-hoc browser test | crashing page shows fallback, rest of app survives, navigation/“Go to Dashboard” recovers |
| Static release gate | `node scripts/phase5-static-gate.mjs` | Alone: 8 passed, 7 Android checks SKIPPED, **2 BLOCKED** (`dist/` missing → `vite build` not run) |

## Defects found and fixed across the verification rounds
1. **Dashboard crashed on load** — `Gauge` icon not imported (ReferenceError → blank app).
2. **Knowledge Base unreachable** from the sidebar / ☰ menu.
3. **Service worker cached authenticated admin API responses** and replayed them offline (cache bumped to v2).
4. **Google sign-in would be blocked by the CSP** (`signInWithPopup` loads `apis.google.com`); `script-src` now allows exactly that one extra host (not live-verified).
5. Security Center violated the Rules of Hooks; command palette ignored Enter.
6. **No error boundary** — any view crash blanked the whole console. Added app- and page-level boundaries.
7. **Light theme**: unreadable text in ~20 places (config diff, status pills, help card, tables, hold-to-confirm buttons), inline dark-theme colors hardcoded in views, and a dark-on-dark role selector on Users. Fixed via theme variables; verified by the contrast audit.
8. **Mobile top bar** overlapped (breadcrumb vs. API badge); secondary controls now hide below 560px.
9. **Black screen after deploy** — without `VITE_FIREBASE_*` variables Firebase threw `auth/invalid-api-key` at module load and nothing rendered. Reproduced, fixed (safe init + setup screen + boot guard), regression-tested. Also removed an unverified `manualChunks` build setting that could cause blank pages.
10. **Mobile**: last 67 px of every page hidden behind the bottom dock; 330+ text runs at 9–10 px; inputs under 16 px (iOS zoom); 29–32 px touch targets; wide tables unusable. Fixed with card tables, 40–44 px targets, 12 px minimum body text, dock-safe padding, compact toolbars.
11. Dead code removed (unused imports, state and an unused export); historical docs moved to `docs/archive/`.

## Documentation consistency
`SETUP-GUIDE-BN.md` is covered by tests: every variable in `.env.example` must appear in the guide, key steps/warnings must be present, and the guide must contain no secret-looking strings.

## NOT run (blocked: no network access in this environment)
`npm install` / `package-lock.json` (timed out, exit 124), `npm audit`, `vite build`, the browser tests against a real Vite build, Firebase Emulator rules tests, live Google sign-in, any real-device test, any GitHub Actions run.
