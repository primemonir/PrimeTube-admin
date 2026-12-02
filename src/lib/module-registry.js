/**
 * Declarative registry for Admin workspaces.
 * Add a module here before wiring its navigation and view. The registry is
 * metadata only; backend authorization remains authoritative.
 */
const active = [
  ['Dashboard', 'overview', 'dashboard:read'],
  ['Live Operations', 'operations', 'dashboard:read'],
  ['Diagnostic Center', 'operations', 'dashboard:read'],
  ['Analytics', 'insights', 'analytics:read'],
  ['Remote Commands', 'app-control', 'config:write'],
  ['AI Governance', 'intelligence', 'ai:read'],
  ['Personal Assistant', 'intelligence', 'ai:read'],
  ['Knowledge Base', 'intelligence', 'ai:read'],
  ['Automation Center', 'automation', 'automation:read'],
  ['Bot Management', 'automation', 'automation:read'],
  ['Approval Inbox', 'governance', 'ai:read'],
  ['App Settings', 'app-control', 'config:read'],
  ['Navigation Studio', 'app-control', 'config:write'],
  ['Branding Studio', 'app-control', 'config:write'],
  ['Feature Flags', 'app-control', 'config:write'],
  ['Announcements', 'communications', 'notifications:read'],
  ['Maintenance Mode', 'app-control', 'config:write'],
  ['Configuration History', 'app-control', 'config:read'],
  ['Users', 'people', 'users:read'],
  ['Administrators', 'security', 'admins:read'],
  ['Devices', 'people', 'devices:read'],
  ['Crash Reports', 'operations', 'crashes:read'],
  ['Privacy Requests', 'governance', 'privacy:read'],
  ['Retention Preview', 'governance', 'retention:preview'],
  ['Release Manager', 'releases', 'releases:read'],
  ['Build History', 'releases', 'releases:read'],
  ['Upstream Tracker', 'operations', 'dashboard:read'],
  ['Security Center', 'security', 'dashboard:read'],
  ['Audit Logs', 'security', 'audit:read'],
  ['Support Inbox', 'support', 'support:read'],
  ['Help & Runbooks', 'help', 'dashboard:read'],
];

export const ADMIN_MODULES = Object.freeze(active.map(([page, category, permission]) => Object.freeze({
  id: page.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  page,
  category,
  requiredPermission: permission,
  status: 'active',
})));

export const FUTURE_MODULE_BLUEPRINTS = Object.freeze([
  Object.freeze({ id: 'backup-recovery', name: 'Backup & Recovery', category: 'reliability', status: 'planned' }),
  Object.freeze({ id: 'integration-marketplace', name: 'Integration Marketplace', category: 'platform', status: 'planned' }),
  Object.freeze({ id: 'module-registry', name: 'Module Registry', category: 'platform', status: 'planned' }),
]);

export const ADMIN_PAGE_NAMES = Object.freeze(ADMIN_MODULES.map(module => module.page));

export function getAdminModule(page) {
  return ADMIN_MODULES.find(module => module.page === page) || null;
}

/**
 * Next-Gen v2 hub map: the 31 operational pages grouped into 10 smart hubs.
 * Adding a page to a hub here automatically gives it sidebar navigation,
 * a hub tab, a command-palette entry and a URL route (#hub?tab=page).
 */
export const ADMIN_HUBS = Object.freeze([
  { id: 'overview', title: 'Command Center', pages: ['Dashboard'] },
  { id: 'analytics', title: 'Analytics', pages: ['Analytics'] },
  { id: 'users', title: 'Users & Access', pages: ['Users', 'Devices', 'Administrators'] },
  { id: 'control', title: 'App Control', pages: ['Feature Flags', 'Navigation Studio', 'Branding Studio', 'Maintenance Mode', 'Configuration History'] },
  { id: 'releases', title: 'Releases & Remote', pages: ['Release Manager', 'Remote Commands', 'Build History'] },
  { id: 'announcements', title: 'Announcements', pages: ['Announcements'] },
  { id: 'support', title: 'Support & Crashes', pages: ['Support Inbox', 'Crash Reports'] },
  { id: 'automation', title: 'Automation & AI', pages: ['Approval Inbox', 'AI Governance', 'Automation Center', 'Bot Management', 'Knowledge Base', 'Personal Assistant'] },
  { id: 'security', title: 'Security & Health', pages: ['Security Center', 'Diagnostic Center', 'Live Operations', 'Upstream Tracker', 'Audit Logs'] },
  { id: 'settings', title: 'Settings & Privacy', pages: ['App Settings', 'Privacy Requests', 'Retention Preview', 'Help & Runbooks'] },
].map(hub => Object.freeze({ ...hub, pages: Object.freeze([...hub.pages]) })));

export function hubForPage(page) {
  return ADMIN_HUBS.find(hub => hub.pages.includes(page)) || ADMIN_HUBS[0];
}
export function hubById(id) {
  return ADMIN_HUBS.find(hub => hub.id === id) || null;
}
export const pageSlug = (page) => page.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function pageForSlug(slug) {
  return ADMIN_PAGE_NAMES.find(page => pageSlug(page) === slug) || null;
}

/** One-line, page-specific descriptions shown under each page heading. */
export const PAGE_DESCRIPTIONS = Object.freeze({
  Dashboard: 'Live KPIs, platform health and readiness — all from real server data.',
  Analytics: 'Growth, sessions and version trends from trusted app telemetry.',
  Users: 'Search, inspect and manage app user accounts.',
  Devices: 'Registered devices, app versions and push status.',
  Administrators: 'Admin directory merged from the allowlist and Firestore roles.',
  'Feature Flags': 'Roll out or pause app features for Android clients.',
  'Navigation Studio': 'Control which tabs the Android app shows.',
  'Branding Studio': 'App name, tagline and brand colors.',
  'Maintenance Mode': 'Pause the app with a message and an expiry.',
  'Configuration History': 'Published versions, diffs and one-click rollback.',
  'App Settings': 'Workspace preferences for this console only.',
  'Release Manager': 'OTA releases, staged rollouts and force-update policy.',
  'Remote Commands': 'Versioned commands sent to Android clients and their ack states.',
  'Build History': 'CI builds and release artifacts.',
  Announcements: 'Push campaigns with live Android preview and delivery states.',
  'Support Inbox': 'User support tickets and replies.',
  'Crash Reports': 'Crash and ANR reports from the Android app.',
  'Approval Inbox': 'Human approvals for sensitive automation and AI actions.',
  'AI Governance': 'AI capabilities, policies and usage controls.',
  'Automation Center': 'Event workflows and scheduled automations.',
  'Bot Management': 'Bot identities and reusable blueprints.',
  'Knowledge Base': 'Documents the assistant can cite.',
  'Personal Assistant': 'Ask for data or actions in plain language.',
  'Security Center': 'Security gates with pass / blocked status and fix guides.',
  'Diagnostic Center': 'Live diagnostics across services and upstreams.',
  'Live Operations': 'Real-time operational signals.',
  'Upstream Tracker': 'Upstream dependency status.',
  'Audit Logs': 'Tamper-evident administrator activity trail.',
  'Privacy Requests': 'Data export and deletion requests awaiting approval.',
  'Retention Preview': 'Records approaching their retention limit (preview only).',
  'Help & Runbooks': 'Step-by-step operational runbooks.',
});
