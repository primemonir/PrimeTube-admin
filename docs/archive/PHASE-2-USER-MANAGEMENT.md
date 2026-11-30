# Phase 2 — User Management APIs

## Server functions

| Function | Method | Permission | Behavior |
|---|---|---|---|
| `admin-users` | GET | `users:read` | Bounded 1–50 user list, cursor pagination, status and online filters |
| `admin-user-search` | GET | `users:read` | UID exact lookup; prefix search over `displayNameLower` or `emailLower`; status/presence filters |
| `admin-user-index` | POST | `users:index` (super_admin only) | Backfills existing Firebase Auth users into normalized Firestore search fields in pages of 500 |
| `admin-user-action` | PATCH | `users:write` | Ban/unban by Firebase Auth disabled state, refresh-token revocation and profile update |
| `admin-user-force-logout` | POST | `users:force_logout` | Revokes Firebase refresh tokens, increments session epoch, expires known device presence |
| `admin-user-role` | PATCH | `users:role` | Changes `users/{uid}.appRole` among `user`, `moderator`, `admin`; does not grant Admin Dashboard access |
| `admin-user-delete` | DELETE | `users:delete` (super_admin only) | Exact UID confirmation, Firebase Auth deletion and cleanup of known user-owned records |

## Search index and pagination

Run **Users → Index existing users** as a super administrator after deploying the new functions. It pages through Firebase Authentication accounts (500 at a time) and writes normalized `displayNameLower` and `emailLower` fields. The UI can continue indexing in multiple requests up to 10,000 accounts per click; run again if the response says more remain.

Name and email search are prefix searches, not arbitrary substring/full-text search. UID lookup is exact. Search requires the supplied Firestore composite indexes. Deploy with:

```bash
firebase deploy --only firestore:indexes
```

The users list uses `sortAt` (last sign-in, falling back to account creation) for stable ordering. `lastSeenAt` remains the actual recorded sign-in/heartbeat time and is not fabricated for accounts that have never signed in.

## User role boundary

`appRole` is an application-level role stored on the user profile. It is not a Firebase custom claim and it is not an Admin Dashboard role. Android must enforce the application role in trusted server-side operations before relying on it for authorization. Dashboard administrators remain managed through `admins/{uid}` and the separate allowlist/RBAC workflow. The user APIs reject mutation of active administrator identities.

## Force logout semantics

Firebase refresh tokens are revoked and Firestore session/presence state is invalidated. Firebase ID tokens already issued may remain cryptographically valid until expiry; protected server functions use revocation checking. Android should observe auth state, refresh/verify tokens, and enforce `sessionEpoch`/`forceLogoutAt` to improve client-side response. A purely offline client cannot be remotely logged out until it reconnects.

## Permanent deletion scope

Deletion is intentionally restricted to `super_admin`, requires typing the exact UID, blocks self-deletion and protects active Dashboard administrator identities. It removes the Firebase Auth identity, user profile, devices, ingestion events/quotas, daily per-user analytics, crash reports, privacy requests, remote acknowledgement subdocuments, support tickets and their message subcollections, and presence record. A minimal administrator audit record is retained. Aggregate `analyticsDaily` counters are not decremented because they are anonymized aggregates. If Cloud Storage or other user-owned collections are added later, extend this cleanup workflow before claiming those records are deleted.

The workflow writes `deletionState: deletion_pending` before destructive operations. If a later service operation fails, the profile remains as a reconciliation marker and the endpoint returns an unconfirmed failure; inspect Auth and Firestore before retrying.
