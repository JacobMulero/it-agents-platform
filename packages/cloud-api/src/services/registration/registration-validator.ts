export interface RegistrationTokenRow {
  id: string;
  tenant_id: string;
  token_hash: string;
  type: 'one-use' | 'multi-use';
  max_uses: number;
  use_count: number;
  expires_at: string;
  revoked: boolean;
}

export interface AgentRow {
  id: string;
  tenant_id: string;
  fingerprint: string;
}

export type ValidationResult =
  | { valid: true }
  | { valid: false; reason: string; message: string };

export function validateToken(token: RegistrationTokenRow | null): ValidationResult {
  if (!token) {
    return { valid: false, reason: 'TOKEN_NOT_FOUND', message: 'Registration token not found' };
  }

  if (token.revoked) {
    return { valid: false, reason: 'TOKEN_REVOKED', message: 'Registration token has been revoked' };
  }

  if (new Date(token.expires_at) < new Date()) {
    return { valid: false, reason: 'TOKEN_EXPIRED', message: 'Registration token has expired' };
  }

  if (token.type === 'one-use' && token.use_count >= token.max_uses) {
    return { valid: false, reason: 'TOKEN_ALREADY_USED', message: 'One-use registration token has already been used' };
  }

  if (token.type === 'multi-use' && token.use_count >= token.max_uses) {
    return { valid: false, reason: 'TOKEN_MAX_USES_REACHED', message: 'Registration token has reached maximum number of uses' };
  }

  return { valid: true };
}

export function validateFingerprint(existingAgent: AgentRow | null): ValidationResult {
  if (existingAgent) {
    return { valid: false, reason: 'FINGERPRINT_DUPLICATE', message: 'An agent with this fingerprint is already registered' };
  }

  return { valid: true };
}

export function validateTenantLimits(agentCount: number, maxAgents: number): ValidationResult {
  if (agentCount >= maxAgents) {
    return { valid: false, reason: 'AGENT_LIMIT_REACHED', message: 'Tenant has reached the maximum number of agents' };
  }

  return { valid: true };
}
