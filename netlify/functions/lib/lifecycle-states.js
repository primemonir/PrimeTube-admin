export const REMOTE_COMMAND_STATES = Object.freeze([
  'draft', 'published', 'pending', 'received', 'confirmed', 'rejected', 'timed_out', 'cancelled',
]);
export const FCM_DELIVERY_STATES = Object.freeze([
  'queued', 'sent_to_fcm', 'accepted_by_fcm', 'delivered', 'failed', 'expired',
]);

const REMOTE_TRANSITIONS = Object.freeze({
  draft: ['published', 'cancelled', 'timed_out'],
  published: ['pending', 'cancelled', 'timed_out'],
  pending: ['received', 'cancelled', 'timed_out'],
  received: ['confirmed', 'rejected', 'timed_out'],
  confirmed: [],
  rejected: [],
  timed_out: [],
  cancelled: [],
});
const FCM_TRANSITIONS = Object.freeze({
  queued: ['sent_to_fcm', 'expired'],
  sent_to_fcm: ['accepted_by_fcm', 'failed', 'expired'],
  accepted_by_fcm: ['delivered', 'failed', 'expired'],
  delivered: [],
  failed: [],
  expired: [],
});

export function canTransitionRemoteCommand(from, to) {
  return Boolean(REMOTE_TRANSITIONS[from]?.includes(to));
}
export function canTransitionFcmDelivery(from, to) {
  return Boolean(FCM_TRANSITIONS[from]?.includes(to));
}
export function isRemoteCommandTerminal(state) {
  return ['confirmed', 'rejected', 'timed_out', 'cancelled'].includes(state);
}
export function isFcmDeliveryTerminal(state) {
  return ['delivered', 'failed', 'expired'].includes(state);
}
