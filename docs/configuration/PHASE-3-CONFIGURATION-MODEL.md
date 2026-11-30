# Phase 3 — Admin Control Center & Configuration

## Scope implemented in this source snapshot

- App Settings: admin console appearance preferences (system/dark/light, accent preset, density, radius, motion).
- Navigation Studio: three explicit policy views — User Controls, Admin Defaults, Admin Locked. The Android baseline contains eight tabs; Subscriptions and Library are mandatory and cannot be hidden.
- Branding Studio: editable app display name, tagline and color draft with a local preview. It does not alter Android resources or launcher icons.
- Feature Flags: draft availability switches for Shorts, Music, Downloads, Explore and the proposed new player.
- Maintenance Mode: draft enablement, user message and administrator bypass preference.
- Configuration History: records local draft saves in the current browser only.

## Trust boundaries

All controls in this phase are draft-only. Drafts are stored in browser localStorage. No browser action publishes to Firestore, sends a command to Android, changes user access, starts maintenance, or toggles a live feature. The UI explicitly communicates this boundary.

## Required production contract (later integration)

1. Store published configuration in versioned Firestore documents, never trust client role claims.
2. Validate each field and enforce RBAC in Netlify Functions using verified Firebase ID tokens and server-side UID roles.
3. Create immutable audit events with actor UID, role, action, target, before/after hashes, request ID and timestamp.
4. Publish Android changes as idempotent commands with command ID, config version, expiry and retry policy.
5. Distinguish saved, accepted, dispatched, received and applied states. Only Android's authenticated `applied` acknowledgement marks success.
6. Enforce locked navigation items server-side and in the Android app. User controls cannot override Admin Locked policy.
7. Branding changes must map only to Android-supported resources. Never claim arbitrary remote launcher-icon replacement.
8. Maintenance mode must support start/end time, emergency bypass, preview, confirmation and automatic expiry.

## Known limitation

This is a front-end configuration workspace, not a live control plane. Backend publication, Android application and server audit persistence are not enabled in this phase snapshot.
