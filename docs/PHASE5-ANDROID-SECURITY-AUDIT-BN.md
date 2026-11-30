# Phase 5 — Android Security Audit Notes

তারিখ: ১৮ নভেম্বর ২০২৬  
অবস্থা: Static source review; Gradle/Android Lint ও device validation pending.

## Immutable identity

- `applicationId`: `app.primetube`
- `namespace`: `io.github.aedev.flow`
- Release build: `isDebuggable=false`, R8 minification enabled, resource shrinking enabled.
- FOSS flavor must remain Firebase-free; GitHub flavor is the optional Admin/Firebase integration surface.

## Backup / restore boundary

`allowBackup=true` is currently intentional and guarded by explicit backup allowlists:
- Cloud backup includes selected settings/profile metadata only.
- Device transfer includes additional user library/preferences data.
- Private install-only identity, cache and other excluded files must remain excluded.
- The custom `FlowBackupAgent` performs post-restore cleanup and reopens the default profile.

Do not replace these rules with a broad root-directory backup. Any future additions require privacy review and backup/restore regression tests.

## Cleartext networking (scoped)

Source investigation result:

- `StreamProxyServer` is an *inbound* server socket (`0.0.0.0`, random port) that a DLNA renderer connects to. Inbound connections are not governed by cleartext policy.
- `DlnaCastManager` makes *outbound* HTTP requests (OkHttp) to renderer description/control URLs on private LAN IPs. These require cleartext.
- WebDAV sync targets are user-configured and may be local HTTP servers.
- Network Security Config cannot match IP ranges, so private-IP cleartext cannot be allowlisted individually; globally disabling cleartext would break DLNA casting and local servers.

Implemented (`res/xml/network_security_config.xml`): base policy keeps cleartext for LAN/user-chosen hosts; all Google, Firebase, YouTube, GitHub-release, Netlify and Prime Tube Admin hosts (with subdomains) are **HTTPS-only**; only system CA trust anchors are used. The Admin bridge additionally enforces `https` + a single allowed host in code (`AdminBridgePolicy.isAllowedApiBaseUrl`).

Residual risk (not eliminated): arbitrary user-supplied or redirect-to-HTTP URLs outside the listed domains can still use cleartext. Planned mitigation requires an app-level policy (HTTPS-only unless the host resolves to a private/link-local address) and **physical-device DLNA verification**; DLNA compatibility is not claimed until tested on real renderers.

## Exported components

The manifest contains exported launcher/TV/widget/media entry points. They must be reviewed with intent filters, caller expectations, URI validation and Android version behavior. Do not blindly set exported=false on system integration entry points; that can break playback, widgets, deep links or TV launches. Run Android Lint and component-specific device tests before release.

## Verification limitations

This audit is static source inspection only. Android Gradle compile, Lint task execution, merged-manifest inspection, APK analyzer, exported-component runtime checks and physical-device DLNA/backup tests have not yet passed in this environment.
