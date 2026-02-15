import { describe, it, expect } from 'vitest';
import {
  validateToken,
  validateFingerprint,
  validateTenantLimits,
} from '../../../services/registration/registration-validator.js';
import type {
  RegistrationTokenRow,
  AgentRow,
} from '../../../services/registration/registration-validator.js';

function makeToken(overrides: Partial<RegistrationTokenRow> = {}): RegistrationTokenRow {
  return {
    id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    tenant_id: '11111111-2222-3333-4444-555555555555',
    token_hash: 'abc123',
    type: 'one-use',
    max_uses: 1,
    use_count: 0,
    expires_at: new Date(Date.now() + 3600_000).toISOString(),
    revoked: false,
    ...overrides,
  };
}

describe('registration-validator', () => {
  describe('validateToken', () => {
    it('should reject null token as TOKEN_NOT_FOUND', () => {
      const result = validateToken(null);
      expect(result).toEqual({
        valid: false,
        reason: 'TOKEN_NOT_FOUND',
        message: expect.any(String),
      });
    });

    it('should reject expired token as TOKEN_EXPIRED', () => {
      const token = makeToken({
        expires_at: new Date(Date.now() - 1000).toISOString(),
      });
      const result = validateToken(token);
      expect(result).toEqual({
        valid: false,
        reason: 'TOKEN_EXPIRED',
        message: expect.any(String),
      });
    });

    it('should reject revoked token as TOKEN_REVOKED', () => {
      const token = makeToken({ revoked: true });
      const result = validateToken(token);
      expect(result).toEqual({
        valid: false,
        reason: 'TOKEN_REVOKED',
        message: expect.any(String),
      });
    });

    it('should reject one-use token already used as TOKEN_ALREADY_USED', () => {
      const token = makeToken({ type: 'one-use', max_uses: 1, use_count: 1 });
      const result = validateToken(token);
      expect(result).toEqual({
        valid: false,
        reason: 'TOKEN_ALREADY_USED',
        message: expect.any(String),
      });
    });

    it('should reject multi-use token with max uses reached as TOKEN_MAX_USES_REACHED', () => {
      const token = makeToken({ type: 'multi-use', max_uses: 5, use_count: 5 });
      const result = validateToken(token);
      expect(result).toEqual({
        valid: false,
        reason: 'TOKEN_MAX_USES_REACHED',
        message: expect.any(String),
      });
    });

    it('should accept valid one-use token not yet used', () => {
      const token = makeToken({ type: 'one-use', max_uses: 1, use_count: 0 });
      const result = validateToken(token);
      expect(result).toEqual({ valid: true });
    });

    it('should accept valid multi-use token with remaining uses', () => {
      const token = makeToken({ type: 'multi-use', max_uses: 5, use_count: 3 });
      const result = validateToken(token);
      expect(result).toEqual({ valid: true });
    });
  });

  describe('validateFingerprint', () => {
    it('should reject duplicate fingerprint as FINGERPRINT_DUPLICATE', () => {
      const existingAgent: AgentRow = {
        id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
        tenant_id: '11111111-2222-3333-4444-555555555555',
        fingerprint: 'fp-abc-123',
      };
      const result = validateFingerprint(existingAgent);
      expect(result).toEqual({
        valid: false,
        reason: 'FINGERPRINT_DUPLICATE',
        message: expect.any(String),
      });
    });

    it('should accept when no existing agent with that fingerprint', () => {
      const result = validateFingerprint(null);
      expect(result).toEqual({ valid: true });
    });
  });

  describe('validateTenantLimits', () => {
    it('should reject when agent limit reached as AGENT_LIMIT_REACHED', () => {
      const result = validateTenantLimits(10, 10);
      expect(result).toEqual({
        valid: false,
        reason: 'AGENT_LIMIT_REACHED',
        message: expect.any(String),
      });
    });

    it('should reject when agent count exceeds max', () => {
      const result = validateTenantLimits(11, 10);
      expect(result).toEqual({
        valid: false,
        reason: 'AGENT_LIMIT_REACHED',
        message: expect.any(String),
      });
    });

    it('should accept when agent count is below max', () => {
      const result = validateTenantLimits(5, 10);
      expect(result).toEqual({ valid: true });
    });
  });
});
