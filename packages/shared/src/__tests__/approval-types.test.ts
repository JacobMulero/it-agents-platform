import { describe, it, expect } from 'vitest';
import type {
  ApprovalRequest,
  ApprovalDecision,
  ApprovalStatus,
  ApprovalPolicy,
} from '@it-agents/shared';

describe('Approval types', () => {
  it('ApprovalRequest should contain context and risk level', () => {
    const request: ApprovalRequest = {
      id: 'apr-001',
      agent_id: 'agent-001',
      tenant_id: 'tenant-001',
      command: 'rm -rf /tmp/cache',
      context: 'Cleanup temporary cache files',
      risk_level: 'high',
      created_at: '2026-02-15T12:00:00Z',
      expires_at: '2026-02-15T12:05:00Z',
    };
    expect(request.risk_level).toBe('high');
  });

  it('ApprovalDecision should contain decision and operator', () => {
    const decision: ApprovalDecision = {
      approval_id: 'apr-001',
      decision: 'approved',
      decided_by: 'user-001',
      decided_at: '2026-02-15T12:01:00Z',
      reason: 'Safe to clean tmp',
    };
    expect(decision.decision).toBe('approved');
  });

  it('ApprovalStatus should be a restricted union', () => {
    const statuses: ApprovalStatus[] = [
      'pending',
      'approved',
      'rejected',
      'expired',
    ];
    expect(statuses).toHaveLength(4);
  });

  it('ApprovalPolicy should be a restricted union', () => {
    const policies: ApprovalPolicy[] = [
      'always-ask',
      'allowlist',
      'critical-only',
      'autonomous',
    ];
    expect(policies).toHaveLength(4);
  });
});
