import { ADMIN_PAGE_NAMES } from './module-registry.js';

export { ADMIN_PAGE_NAMES } from './module-registry.js';

const CONFIG_PAGES = new Set(['App Settings', 'Navigation Studio', 'Branding Studio', 'Feature Flags', 'Maintenance Mode', 'Configuration History']);
const DATA_PAGES = new Set(['Analytics', 'Users', 'Administrators', 'Devices', 'Crash Reports', 'Privacy Requests', 'Retention Preview', 'Audit Logs', 'Support Inbox']);
const RELEASE_PAGES = new Set(['Release Manager', 'Build History']);
const STATUS_PAGES = new Set(['Live Operations', 'Diagnostic Center', 'Upstream Tracker', 'Security Center']);

export function getAdminPageKind(page) {
  if (!ADMIN_PAGE_NAMES.includes(page)) return 'help';
  if (page === 'Dashboard') return 'dashboard';
  if (CONFIG_PAGES.has(page)) return 'configuration';
  if (DATA_PAGES.has(page)) return 'data';
  if (RELEASE_PAGES.has(page)) return 'release';
  if (page === 'Announcements') return 'notifications';
  if (page === 'Remote Commands') return 'remote';
  if (page === 'AI Governance') return 'ai';
  if (page === 'Knowledge Base') return 'knowledge';
  if (page === 'Personal Assistant') return 'assistant';
  if (page === 'Automation Center' || page === 'Bot Management') return 'automation';
  if (page === 'Approval Inbox') return 'approvals';
  if (STATUS_PAGES.has(page)) return 'status';
  return 'help';
}

export const ADMIN_QUICK_ACTIONS = Object.freeze([
  { label: 'Review system readiness', page: 'Security Center', description: 'Configuration, security and production blockers' },
  { label: 'Open diagnostic center', page: 'Diagnostic Center', description: 'Live Firestore, API, Android and FCM health probes' },
  { label: 'Open users', page: 'Users', description: 'Review the latest bounded user records' },
  { label: 'Open support inbox', page: 'Support Inbox', description: 'Review and respond to support tickets' },
  { label: 'Open release workspace', page: 'Release Manager', description: 'Prepare release metadata, staged rollout and rollback' },
  { label: 'Open notification workspace', page: 'Announcements', description: 'Prepare and dispatch FCM campaigns with timeline' },
  { label: 'Review remote commands', page: 'Remote Commands', description: 'Track backend publication and Android acknowledgements' },
  { label: 'Review approvals', page: 'Approval Inbox', description: 'Review pending human decisions and approval history' },
  { label: 'Review AI governance', page: 'AI Governance', description: 'Read recommendations and record human approval decisions' },
  { label: 'Open PRIME Assistant', page: 'Personal Assistant', description: 'Guided, read-only operational help' },
  { label: 'Open Automation Center', page: 'Automation Center', description: 'Create approval-gated workflow drafts' },
  { label: 'Review audit logs', page: 'Audit Logs', description: 'Inspect privileged actions and outcomes' },
]);
