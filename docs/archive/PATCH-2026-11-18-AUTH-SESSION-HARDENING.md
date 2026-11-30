# Patch — 2026-11-18: Authentication Session Hardening

## Scope
This patch hardens the browser authentication gate. It does not change Firebase project settings, Firestore data, Netlify environment variables, Android source, release signing, or production deployment.

## Changes
- Added a monotonically increasing auth revision guard so a late administrator-verification response cannot authorize an account after a newer sign-out/account-change event.
- Added effect cleanup protection so async verification cannot update an unmounted React tree.
- Validates that the server-returned administrator UID exactly matches the currently authenticated Firebase UID.
- Handles Firebase auth-state restoration errors with a safe signed-out state.
- Prevents repeated sign-in popup submissions while a popup operation is pending.
- Provides a distinct popup-blocked message and disabled/busy button feedback.
- Preserves the current authorized session UI if sign-out itself fails; the app does not clear the admin state before Firebase confirms sign-out.
- Adds accessible status/alert labels, visible keyboard focus, and reduced-motion-aware spinner behavior.

## Security boundary
The browser gate is a usability and session-state layer, not the authorization boundary. Every privileged Netlify Function must continue to verify the Firebase ID token, revocation status, administrator UID, active state, role and required permission on the server.

## Not claimed
- No Firebase or Netlify Console change was made.
- No Service Account was created and no secret was added.
- No live deploy or production connection was performed.
- No Android integration was completed by this patch.
- Comprehensive test/build/security validation remains reserved for the final release gate, per project instruction.
