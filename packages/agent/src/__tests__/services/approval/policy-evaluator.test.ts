import { describe, it, expect } from 'vitest';
import { shouldRequestApproval } from '../../../services/approval/policy-evaluator.js';
import type { RiskLevel, ApprovalPolicy } from '@it-agents/shared';

describe('policy-evaluator', () => {
  it('autonomous: never needs approval', () => {
    const result = shouldRequestApproval('rm -rf /tmp', 'critical', { mode: 'autonomous', default_timeout_minutes: 60 });
    expect(result.needsApproval).toBe(false);
  });

  it('always-ask: always needs approval', () => {
    const result = shouldRequestApproval('ls /tmp', 'low', { mode: 'always-ask', default_timeout_minutes: 60 });
    expect(result.needsApproval).toBe(true);
  });

  it('critical-only: medium risk does not need approval', () => {
    const result = shouldRequestApproval('df -h', 'medium', { mode: 'critical-only', default_timeout_minutes: 60 });
    expect(result.needsApproval).toBe(false);
  });

  it('critical-only: high risk needs approval', () => {
    const result = shouldRequestApproval('rm -rf /var/log', 'high', { mode: 'critical-only', default_timeout_minutes: 60 });
    expect(result.needsApproval).toBe(true);
  });

  it('critical-only: critical risk needs approval', () => {
    const result = shouldRequestApproval('reboot', 'critical', { mode: 'critical-only', default_timeout_minutes: 60 });
    expect(result.needsApproval).toBe(true);
  });

  it('allowlist: action matching pattern does not need approval', () => {
    const result = shouldRequestApproval('check-disk', 'low', {
      mode: 'allowlist',
      allowlist: [{ action: 'check-*', description: 'All checks' }],
      default_timeout_minutes: 60,
    });
    expect(result.needsApproval).toBe(false);
  });

  it('allowlist: action not matching needs approval', () => {
    const result = shouldRequestApproval('restart-nginx', 'medium', {
      mode: 'allowlist',
      allowlist: [{ action: 'check-*', description: 'All checks' }],
      default_timeout_minutes: 60,
    });
    expect(result.needsApproval).toBe(true);
  });
});
