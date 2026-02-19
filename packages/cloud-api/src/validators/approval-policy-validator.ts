import type { ApprovalPolicy } from '@it-agents/shared';

const VALID_MODES: ApprovalPolicy[] = ['always-ask', 'allowlist', 'critical-only', 'autonomous'];

interface AllowlistEntry {
  action: string;
  description: string;
}

export interface ApprovalPolicyInput {
  mode: ApprovalPolicy;
  allowlist?: AllowlistEntry[];
  default_timeout_minutes: number;
}

interface ValidationResult {
  valid: boolean;
  error?: string;
}

export function validateApprovalPolicy(input: ApprovalPolicyInput): ValidationResult {
  if (!VALID_MODES.includes(input.mode)) {
    return { valid: false, error: `Invalid mode: ${input.mode}. Must be one of: ${VALID_MODES.join(', ')}` };
  }

  if (input.mode === 'allowlist') {
    if (!input.allowlist || !Array.isArray(input.allowlist) || input.allowlist.length === 0) {
      return { valid: false, error: 'allowlist mode requires a non-empty allowlist array' };
    }
  }

  if (
    typeof input.default_timeout_minutes !== 'number' ||
    input.default_timeout_minutes < 1 ||
    input.default_timeout_minutes > 1440
  ) {
    return { valid: false, error: 'default_timeout_minutes must be between 1 and 1440' };
  }

  return { valid: true };
}
