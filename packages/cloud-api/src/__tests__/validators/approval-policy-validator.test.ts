import { describe, it, expect } from 'vitest';
import { validateApprovalPolicy } from '../../validators/approval-policy-validator.js';

describe('approval-policy-validator', () => {
  it('should accept always-ask policy', () => {
    const result = validateApprovalPolicy({ mode: 'always-ask', default_timeout_minutes: 60 });
    expect(result.valid).toBe(true);
  });

  it('should accept critical-only policy', () => {
    const result = validateApprovalPolicy({ mode: 'critical-only', default_timeout_minutes: 30 });
    expect(result.valid).toBe(true);
  });

  it('should accept autonomous policy', () => {
    const result = validateApprovalPolicy({ mode: 'autonomous', default_timeout_minutes: 60 });
    expect(result.valid).toBe(true);
  });

  it('should accept allowlist with entries', () => {
    const result = validateApprovalPolicy({
      mode: 'allowlist',
      allowlist: [{ action: 'check-*', description: 'All checks' }],
      default_timeout_minutes: 60,
    });
    expect(result.valid).toBe(true);
  });

  it('should reject allowlist without entries', () => {
    const result = validateApprovalPolicy({
      mode: 'allowlist',
      allowlist: [],
      default_timeout_minutes: 60,
    });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('allowlist');
  });

  it('should reject allowlist without allowlist field', () => {
    const result = validateApprovalPolicy({ mode: 'allowlist', default_timeout_minutes: 60 });
    expect(result.valid).toBe(false);
  });

  it('should reject invalid mode', () => {
    const result = validateApprovalPolicy({ mode: 'invalid' as any, default_timeout_minutes: 60 });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('mode');
  });

  it('should reject timeout out of range', () => {
    const result = validateApprovalPolicy({ mode: 'always-ask', default_timeout_minutes: 0 });
    expect(result.valid).toBe(false);
    expect(result.error).toContain('timeout');
  });

  it('should reject timeout above 1440', () => {
    const result = validateApprovalPolicy({ mode: 'always-ask', default_timeout_minutes: 1441 });
    expect(result.valid).toBe(false);
  });
});
