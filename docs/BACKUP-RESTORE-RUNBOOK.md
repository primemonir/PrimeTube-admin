# Backup & Restore Runbook

**Status: documented plan only. No backup has been created or verified from this source tree.** Real backups need Google Cloud access and are part of the hosting stage.

## What must be protected
| Data | Where | Notes |
|---|---|---|
| Firestore (devices, admins, support, releases, audit, config) | Firebase project | Primary state |
| Firebase Auth users | Firebase project | Export via Admin SDK / `firebase auth:export` |
| Android signing keystore | Offline secret store | **Never** in a repo; losing it breaks app updates |
| Netlify environment variables | Netlify | Keep an encrypted offline inventory (names, not values, in git) |

## Recommended configuration (apply at deployment)
1. Enable Firestore **point-in-time recovery** (7-day window).
2. Schedule managed Firestore exports (daily) to a dedicated, access-restricted Cloud Storage bucket with object versioning and a retention rule (e.g. 30 days daily, 12 months monthly).
3. Restrict the bucket and the export service account with least-privilege IAM; no public access.
4. Exclude `rateLimits` (ephemeral) from restore planning.

## Restore safeguards
- Restore **into a new database/project first**, validate, then cut over; never restore over production blindly.
- Before any restore: announce maintenance, set `ANDROID_INGESTION_ENABLED=false`, export current state.
- After restore: re-run the Firestore rules emulator suite, verify an admin login, a device heartbeat and one release record.
- `consentEpoch` ordering protects consent: a restored older epoch cannot override a newer opt-out already acknowledged by devices — verify by sampling devices after restore.

## Recovery drill (must be executed and recorded before launch)
- [ ] Export taken and listed in the bucket
- [ ] Restore into a scratch project completed
- [ ] Row counts compared for `admins`, `devices`, `releases`, `audit`
- [ ] Time to restore recorded (target RTO / RPO agreed)

Do not claim backups exist until every box above is checked with evidence.
