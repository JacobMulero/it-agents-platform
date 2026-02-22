import type { CreateAlertRuleInput, ThresholdCondition } from '@it-agents/shared';

const MIN_DURATION_SECONDS = 30;
const MAX_ANALYSIS_PROMPT_LENGTH = 2000;
const MIN_REMEDIATION_COOLDOWN = 1;
const VALID_REMEDIATION_POLICIES = ['auto-execute', 'require-approval', 'notify-only'] as const;

export interface AlertRuleValidationResult {
  valid: boolean;
  reason?: string;
}

export function validateAlertRuleInput(input: CreateAlertRuleInput): AlertRuleValidationResult {
  if (!input.name || input.name.trim().length === 0) {
    return { valid: false, reason: 'name is required and must be non-empty' };
  }

  if (!input.metric_name || input.metric_name.trim().length === 0) {
    return { valid: false, reason: 'metric_name is required and must be non-empty' };
  }

  if (input.duration_seconds < MIN_DURATION_SECONDS) {
    return { valid: false, reason: `duration_seconds must be at least ${MIN_DURATION_SECONDS}` };
  }

  if (input.type === 'threshold') {
    const cond = input.condition as ThresholdCondition;
    if (cond.value === undefined || cond.value === null || typeof cond.value !== 'number') {
      return { valid: false, reason: 'threshold condition requires a numeric value' };
    }
    if (!cond.operator || !['>', '>=', '<', '<=', '=='].includes(cond.operator)) {
      return { valid: false, reason: 'threshold condition requires a valid operator (>, >=, <, <=, ==)' };
    }
  }

  if (input.analysis_prompt && input.analysis_prompt.length > MAX_ANALYSIS_PROMPT_LENGTH) {
    return { valid: false, reason: `analysis_prompt must not exceed ${MAX_ANALYSIS_PROMPT_LENGTH} characters` };
  }

  if (input.remediation_policy && !VALID_REMEDIATION_POLICIES.includes(input.remediation_policy)) {
    return { valid: false, reason: 'remediation_policy must be auto-execute, require-approval, or notify-only' };
  }

  if (input.remediation_cooldown_minutes !== undefined) {
    if (typeof input.remediation_cooldown_minutes !== 'number' || input.remediation_cooldown_minutes < MIN_REMEDIATION_COOLDOWN) {
      return { valid: false, reason: `remediation_cooldown_minutes must be at least ${MIN_REMEDIATION_COOLDOWN}` };
    }
  }

  return { valid: true };
}
