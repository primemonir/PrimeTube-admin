const ALLOWED_TRIGGERS = new Set(['manual', 'scheduled', 'event']);
const ALLOWED_ACTIONS = new Set(['create_admin_alert', 'prepare_report', 'create_support_digest']);
const ALLOWED_EVENTS = new Set(['crash_rate_threshold', 'remote_command_timeout', 'release_failure', 'support_backlog_threshold', 'security_signal']);
const ALLOWED_INTERVALS = new Set(['daily', 'weekly']);
const cleanText = (value, max = 120) => typeof value === 'string' ? value.trim().slice(0, max) : '';

export function validateAutomationDraft(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Workflow must be an object' };
  const name = cleanText(input.name, 80);
  const description = cleanText(input.description, 300);
  const trigger = input.trigger;
  const action = input.action;
  if (!name || !description) return { error: 'Workflow name and description are required' };
  if (!trigger || !ALLOWED_TRIGGERS.has(trigger.type)) return { error: 'Unsupported trigger type' };
  if (trigger.type === 'scheduled' && !ALLOWED_INTERVALS.has(trigger.interval)) return { error: 'Scheduled trigger must use daily or weekly interval' };
  if (trigger.type === 'event' && !ALLOWED_EVENTS.has(trigger.event)) return { error: 'Unsupported event trigger' };
  if (!action || !ALLOWED_ACTIONS.has(action.type)) return { error: 'Unsupported action type' };
  if (action.type === 'create_admin_alert' && !cleanText(action.severity, 20).match(/^(info|warning|critical)$/)) return { error: 'Alert severity must be info, warning or critical' };
  if (input.enabled === true || input.autoExecute === true || input.executeNow === true) return { error: 'Workflow execution is not available in this phase' };
  return { value: {
    name, description,
    trigger: trigger.type === 'scheduled' ? { type: 'scheduled', interval: trigger.interval } : trigger.type === 'event' ? { type: 'event', event: trigger.event } : { type: 'manual' },
    action: action.type === 'create_admin_alert' ? { type: action.type, severity: cleanText(action.severity, 20) } : { type: action.type },
    status: 'draft', enabled: false, autoExecute: false, executionStatus: 'not_available',
    approvalRequired: true,
  } };
}

export function canTransitionAutomation(current, decision) {
  const allowed = {
    draft: ['submit'],
    awaiting_approval: ['approve', 'reject'],
    approved: ['disable'],
    rejected: [],
    disabled: [],
  };
  return Boolean(allowed[current]?.includes(decision));
}

export function canApproveAutomation(actorUid, workflow) {
  return typeof actorUid === 'string' && Boolean(workflow) && typeof workflow.createdBy === 'string' && workflow.createdBy !== actorUid;
}
