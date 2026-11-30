# OTA & FCM lifecycles (as implemented in source)

Verified by source inspection and contract tests only — **no real-device run has been performed.**

## OTA update (GitHub release flavor only; FOSS flavor has no OTA)
1. `AdminBridgeOtaCheckWorker` calls `android-ota-check` (Firebase ID token + App Check, rate-limited 30/min per uid).
2. Response is accepted only if: `packageId == app.primetube`, version matches `^[0-9A-Za-z._-]{1,48}$`, `sha256` and `signingCertificateSha256` are 64-hex, and the download URL is `https`, no userinfo, port 443, host in {`github.com`, `objects.githubusercontent.com`, `release-assets.githubusercontent.com`}.
3. `UpdateDownloadWorker` downloads to a `.part` file, computes SHA-256, compares with the manifest, checks the archive's package name equals the installed package, then requires the APK signers to be **identical** to the currently installed app's signers (and to match the manifest certificate fingerprint when supplied). Any failure deletes the partial file and reports `CHECKSUM`/`PACKAGE`/`NETWORK`/`STORAGE`.
4. Only a verified file is renamed into place; installation uses `PackageInstaller` with explicit platform user confirmation. Cancel, timeout, rejection and process-death handling are in `OtaInstallLifecycle` (covered by source-level tests; not device-tested).
5. Note: on the plain GitHub-release path (no manifest) the SHA check is skipped but the installed-signer equality check still always applies.

## FCM
1. Token registration (`android-push-token`) requires Firebase Auth, App Check and explicit push consent, plus a monotonically increasing `pushConsentEpoch`; older epochs cannot overwrite newer state.
2. Revocation deletes the stored token and marks permission denied; offline revocations are queued and removed only after server acknowledgement.
3. Admin dispatch (`admin-notification-dispatch`) is data-only and gated by `FCM_DISPATCH_ENABLED`; the app acknowledges after display via `android-notification-ack`.
4. Real FCM delivery requires production Firebase credentials and is **unverified**.

## Remote Config
Fetch requires app identity, consented device and authenticated client → validate → persist **before** the `received` ACK → apply → `applied` only after runtime health, else `rejected`; Last-Known-Good is kept for rollback.
