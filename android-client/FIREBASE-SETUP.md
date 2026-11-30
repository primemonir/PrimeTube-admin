# Android Integration — Firebase Setup

This kit is a client integration template. It does not mean the Android application is already integrated or deployed.

## Before editing the Android app

1. Open the existing Android project and inspect its Gradle wrapper, Kotlin version, `minSdk`, `targetSdk`, dependency catalog and release workflow.
2. In the existing Firebase project `prime-tube-bd`, register the Android app with the exact package/application ID `app.primetube`. Do not create a second Firebase project.
3. Download the Android `google-services.json` from Firebase Console and place it in the app module. Do not commit secrets or replace the existing release keystore.
4. Add the Google Services Gradle plugin and Firebase BoM using versions compatible with the existing Gradle/Kotlin toolchain. Required client SDKs: Firebase Auth, Firebase App Check and the Google Play Integrity App Check provider. Add Firebase Messaging only when the app's notification/token lifecycle is implemented.
5. Confirm Google Sign-In returns a Firebase Auth user. A local DataStore profile is not a Firebase identity; do not silently map users by email.
6. Add compatible `kotlinx-coroutines-android` and `kotlinx-coroutines-play-services` dependencies after inspecting the current dependency catalog.
7. Add the four Kotlin files from this directory to the Android source set and wire the callbacks from the existing app lifecycle/settings screens.

## Required runtime wiring

- Construct one `ForceLogoutListener` after the app's auth/session layer is ready.
- Create `HeartbeatSender` with the production HTTPS Netlify origin and current app version.
- Start it only after explicit diagnostics consent; call `stop()` immediately when consent is withdrawn or the user signs out.
- Create `ConfigAcknowledgement` and `RemoteConfigClient`; connect `onApply` to the app's existing settings/configuration layer.
- Preserve mandatory `Subscriptions` and `Library` navigation tabs.
- Never put Firebase Admin credentials, Service Account JSON, Netlify secrets or signing keys in the Android app.

## Rollout

Keep `ANDROID_INGESTION_ENABLED` disabled until the Android Firebase app, Auth, App Check, consent UI, device registration and acknowledgement path have been tested end-to-end on an internal build.
