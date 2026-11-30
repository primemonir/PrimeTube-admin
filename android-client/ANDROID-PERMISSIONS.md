# Android Integration — Permissions

## Required manifest permission

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

This is a normal permission and does not require a runtime prompt.

## Notifications (Android 13+)

If Firebase Cloud Messaging is enabled in the Android app, declare and request `POST_NOTIFICATIONS` on Android 13 (API 33) and newer. Ask contextually and respect denial. Persist the current permission state and do not treat `granted` as proof that FCM delivered a message.

```xml
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
```

## Avoid unnecessary permissions

The Admin integration kit does not require location, contacts, microphone, camera, phone state, advertising ID, broad storage or accessibility permissions. Do not add them for heartbeat, remote config or acknowledgement.

Use WorkManager only if the product later requires resilient deferred work; do not add a permanent foreground service just to send a periodic heartbeat. Respect Android background execution limits and user consent.
