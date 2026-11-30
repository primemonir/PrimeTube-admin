# Android Integration — Firebase App Check

## Provider

Use Firebase App Check with the Play Integrity provider for the release app. Use the debug provider only for local development and keep its debug token out of production.

Initialize App Check early in `Application.onCreate()` before the first Admin API request. The Android client sends the App Check token in `X-Firebase-AppCheck`; Netlify verifies it server-side against the exact configured Android Firebase App ID.

## Safe rollout

1. Register the Android app in the existing `prime-tube-bd` Firebase project.
2. Configure Play Integrity in Firebase App Check and complete the required Play Console linkage.
3. Add the Firebase App Check client SDK and Play Integrity provider compatible with the existing Gradle setup.
4. Test valid release builds and invalid/missing-token rejection.
5. Configure `ANDROID_FIREBASE_APP_ID` and `ANDROID_APP_CHECK_REQUIRED=true` only after the above is verified.
6. Keep enforcement staged until telemetry shows legitimate clients pass.

Do not paste App Check debug tokens, service account JSON or private keys into source control or chat. App Check does not replace Firebase Authentication or server-side authorization.
