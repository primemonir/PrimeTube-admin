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
