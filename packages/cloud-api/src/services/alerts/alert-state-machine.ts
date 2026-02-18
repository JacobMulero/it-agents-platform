import type { AlertStatus } from '@it-agents/shared';

export type AlertTransition = `${AlertStatus}->${AlertStatus}`;

const VALID_TRANSITIONS = new Set<AlertTransition>([
  'active->resolved',
  'active->acknowledged',
  'active->suppressed',
  'resolved->active',
  'acknowledged->resolved',
  'suppressed->active',
]);

export function canTransition(from: AlertStatus, to: AlertStatus): boolean {
  if (from === to) return false;
  return VALID_TRANSITIONS.has(`${from}->${to}` as AlertTransition);
}
