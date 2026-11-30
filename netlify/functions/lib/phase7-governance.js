const MAX_TEXT = 500;
const ALLOWED_DRY_RUN = new Set(['passed', 'blocked', 'not_run']);
const FORBIDDEN_ACTIONS = new Set(['delete_user_data', 'delete_records', 'disable_all_users', 'publish_release', 'send_notification', 'change_admin_role', 'rotate_credentials']);

function text(value, max = MAX_TEXT) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/** Validate an AI-generated recommendation. This never authorizes execution. */
export function validateAiProposal(input, now = Date.now()) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Proposal must be an object' };
  const proposalId = text(input.proposalId, 80);
  const action = text(input.action, 80);
  const explanation = text(input.explanation);
  const sourceWindow = text(input.sourceWindow, 160);
  const impact = text(input.impact, 300);
  const requiredApprover = text(input.requiredApprover, 120);
  const confidence = Number(input.confidence);
  const expiresAt = Number(input.expiresAt);
  const dryRun = input.dryRun;
  if (!/^[A-Za-z0-9_-]{12,80}$/.test(proposalId)) return { error: 'A valid proposalId is required' };
  if (!/^[a-z][a-z0-9_]{2,79}$/.test(action)) return { error: 'A valid action identifier is required' };
  if (!explanation || !sourceWindow || !impact || !requiredApprover) return { error: 'Explanation, source window, impact and approver are required' };
  if (!['super_admin', 'admin'].includes(requiredApprover)) return { error: 'Required approver must be super_admin or admin' };
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) return { error: 'Confidence must be between 0 and 1' };
  if (!Number.isFinite(expiresAt) || expiresAt <= now || expiresAt > now + 7 * 86400000) return { error: 'Proposal expiry must be within the next 7 days' };
  if (!dryRun || !ALLOWED_DRY_RUN.has(dryRun.status) || !text(dryRun.summary, 300)) return { error: 'A dry-run status and summary are required' };
  if (FORBIDDEN_ACTIONS.has(action)) return { error: 'This action cannot be proposed through AI automation' };
  return { value: {
    proposalId, action, explanation, sourceWindow, confidence, impact,
    expiresAt, dryRun: { status: dryRun.status, summary: text(dryRun.summary, 300) },
    requiredApprover, approvalRequired: true, autoExecute: false,
    executionStatus: 'not_authorized',
  } };
}

const SENSITIVE_KEY = /(authorization|cookie|token|secret|password|api.?key|email|phone|ip(address)?|device.?id|advertising.?id|message.?body|(^|_)uid$|user.?id)/i;
export function redactOperationalData(value, depth = 0) {
  if (depth > 5) return '[omitted]';
  if (Array.isArray(value)) return value.slice(0, 50).map(item => redactOperationalData(item, depth + 1));
  if (!value || typeof value !== 'object') {
    if (typeof value === 'string') return value.slice(0, 1000);
    return value;
  }
  return Object.fromEntries(Object.entries(value).slice(0, 50).map(([key, item]) => [key, SENSITIVE_KEY.test(key) ? '[redacted]' : redactOperationalData(item, depth + 1)]));
}
