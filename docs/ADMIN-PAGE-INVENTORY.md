# Admin Page Inventory (generated from `module-registry.js`)

Status below is the *registry* status; functional completion is tracked in KNOWN-LIMITATIONS.md. Total registered pages: 31.

| # | Page | Category | Permission | Render kind |
|---|---|---|---|---|
| 1 | Dashboard | overview | `dashboard:read` | dashboard |
| 2 | Live Operations | operations | `dashboard:read` | status |
| 3 | Diagnostic Center | operations | `dashboard:read` | status |
| 4 | Analytics | insights | `analytics:read` | data |
| 5 | Remote Commands | app-control | `config:write` | remote |
| 6 | AI Governance | intelligence | `ai:read` | ai |
| 7 | Personal Assistant | intelligence | `ai:read` | assistant |
| 8 | Knowledge Base | intelligence | `ai:read` | knowledge |
| 9 | Automation Center | automation | `automation:read` | automation |
| 10 | Bot Management | automation | `automation:read` | automation |
| 11 | Approval Inbox | governance | `ai:read` | approvals |
| 12 | App Settings | app-control | `config:read` | configuration |
| 13 | Navigation Studio | app-control | `config:write` | configuration |
| 14 | Branding Studio | app-control | `config:write` | configuration |
| 15 | Feature Flags | app-control | `config:write` | configuration |
| 16 | Announcements | communications | `notifications:read` | notifications |
| 17 | Maintenance Mode | app-control | `config:write` | configuration |
| 18 | Configuration History | app-control | `config:read` | configuration |
| 19 | Users | people | `users:read` | data |
| 20 | Administrators | security | `admins:read` | data |
| 21 | Devices | people | `devices:read` | data |
| 22 | Crash Reports | operations | `crashes:read` | data |
| 23 | Privacy Requests | governance | `privacy:read` | data |
| 24 | Retention Preview | governance | `retention:preview` | data |
| 25 | Release Manager | releases | `releases:read` | release |
| 26 | Build History | releases | `releases:read` | release |
| 27 | Upstream Tracker | operations | `dashboard:read` | status |
| 28 | Security Center | security | `dashboard:read` | status |
| 29 | Audit Logs | security | `audit:read` | data |
| 30 | Support Inbox | support | `support:read` | data |
| 31 | Help & Runbooks | help | `dashboard:read` | help |

## Backend functions called by each view file (scanned from source)

| View file | Admin functions |
|---|---|
| `src/components/UserInspectorDrawer.jsx` | `admin-user-inspector` |
| `src/views/ApprovalInbox.jsx` | `admin-ai-governance` |
| `src/views/AssistantAutomationView.jsx` | `admin-ai-capabilities`, `admin-ai-chat`, `admin-ai-document-ingest`, `admin-ai-embeddings`, `admin-ai-knowledge`, `admin-automation`, `admin-automation-events`, `admin-automation-process`, `admin-automation-worker`, `admin-bot-identities` |
| `src/views/ControlView.jsx` | `admin-config-draft`, `admin-config-history`, `admin-config-publish`, `admin-config-rollback`, `admin-config-state` |
| `src/views/DashboardWorkspace.jsx` | `admin-analytics`, `admin-releases` |
| `src/views/DataModule.jsx` | `admin-administrators`, `admin-analytics`, `admin-audit`, `admin-crash-detail`, `admin-crashes`, `admin-devices`, `admin-privacy`, `admin-retention-preview`, `admin-support`, `admin-support-detail`, `admin-user-action`, `admin-user-delete`, `admin-user-force-logout`, `admin-user-index`, `admin-user-role`, `admin-user-search`, `admin-users` |
| `src/views/DiagnosticCenterView.jsx` | `admin-diagnostics` |
| `src/views/OperationalViews.jsx` | `admin-ai-governance`, `admin-notification-dispatch`, `admin-notifications`, `admin-release-action`, `admin-releases`, `admin-remote-sync`, `admin-system-readiness` |
| `src/views/OperationsWorkspaceViews.jsx` | `admin-diagnostics`, `admin-releases` |

Coverage of backend functions with no direct UI caller (by design / pending): `admin-ai-semantic-search`.

All function names referenced by the UI exist in `netlify/functions` (checked by tests/phase5-ui-backend-contract.test.mjs).
