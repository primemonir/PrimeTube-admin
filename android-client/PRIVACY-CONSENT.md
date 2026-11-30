# Android Integration — Privacy Consent

## Consent rules

- Diagnostics consent must default to `false`.
- Explain the purpose, event types, retention and opt-out before asking.
- Start `HeartbeatSender` only after affirmative consent.
- Call `HeartbeatSender.stop()` immediately when consent is withdrawn, the user signs out, or the app's privacy setting is disabled.
- Do not infer consent from sign-in, notification permission or app installation.

## Data minimization

The current ingestion contract sends only Android platform, app version, app-scoped device ID, event ID/type, explicit consent and notification permission state. Do not add precise location, advertising ID, contacts, watch/search history, raw logs, message content or unnecessary personal identifiers.

## User controls

Provide a clear diagnostics toggle and a privacy explanation in the app. Withdrawal must stop future telemetry; document any server-side deletion/export process separately and do not promise deletion until that workflow is implemented and verified.

## FCM consent

Notification permission and campaign eligibility are separate from diagnostics consent. Ask for notification permission only when needed, honor opt-out, and do not label FCM provider acceptance as device delivery. `Delivered` requires an authenticated client receipt.
