import { describe, it, expect, vi, beforeEach } from 'vitest';
import { processDecision } from '../../services/approval-flow-service.js';
import type { ApprovalFlowDeps } from '../../services/approval-flow-service.js';

function createDeps(overrides: Partial<ApprovalFlowDeps> = {}): ApprovalFlowDeps {
  return {
    updateDecision: vi.fn().mockResolvedValue({
      id: 'approval-1',
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      action: 'test',
      context: {},
      risk_level: 'medium',
      status: 'approved',
      timeout_at: '2099-01-01T00:00:00Z',
      decided_by: 'user-1',
      decided_at: '2026-02-21T09:00:00Z',
      decision_comment: null,
      created_at: '2026-02-21T08:00:00Z',
      updated_at: '2026-02-21T09:00:00Z',
    }),
    findApprovalById: vi.fn().mockResolvedValue({
      id: 'approval-1',
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      action: 'test',
      context: {},
      risk_level: 'medium',
      status: 'pending',
      timeout_at: '2099-01-01T00:00:00Z',
      decided_by: null,
      decided_at: null,
      decision_comment: null,
      created_at: '2026-02-21T08:00:00Z',
      updated_at: '2026-02-21T08:00:00Z',
    }),
    publishToServiceBus: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('approval-flow-service', () => {
  it('should update DB and send decision to agent via SB on approval', async () => {
    const deps = createDeps();
    const result = await processDecision(deps, {
      tenantId: 'tenant-1',
      requestId: 'approval-1',
      decision: 'approved',
      decidedBy: 'user-1',
    });

    expect(result.ok).toBe(true);
    expect(deps.updateDecision).toHaveBeenCalledWith('tenant-1', 'approval-1', {
      status: 'approved',
      decided_by: 'user-1',
      decision_comment: undefined,
    });
    expect(deps.publishToServiceBus).toHaveBeenCalledWith('agent-commands', {
      type: 'approval_decision',
      request_id: 'approval-1',
      decision: 'approved',
      decided_by: 'user-1',
      comment: undefined,
    });
  });

  it('should return error when request is already expired', async () => {
    const deps = createDeps({
      findApprovalById: vi.fn().mockResolvedValue({
        id: 'approval-1',
        status: 'expired',
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
      }),
      updateDecision: vi.fn().mockResolvedValue(null),
    });

    const result = await processDecision(deps, {
      tenantId: 'tenant-1',
      requestId: 'approval-1',
      decision: 'approved',
      decidedBy: 'user-1',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('request_expired');
    expect(deps.publishToServiceBus).not.toHaveBeenCalled();
  });

  it('should return error when request is already decided (race condition)', async () => {
    const deps = createDeps({
      findApprovalById: vi.fn().mockResolvedValue({
        id: 'approval-1',
        status: 'approved',
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
      }),
      updateDecision: vi.fn().mockResolvedValue(null),
    });

    const result = await processDecision(deps, {
      tenantId: 'tenant-1',
      requestId: 'approval-1',
      decision: 'rejected',
      decidedBy: 'user-2',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('already_decided');
    expect(deps.publishToServiceBus).not.toHaveBeenCalled();
  });

  it('should return error when request not found', async () => {
    const deps = createDeps({
      findApprovalById: vi.fn().mockResolvedValue(null),
      updateDecision: vi.fn().mockResolvedValue(null),
    });

    const result = await processDecision(deps, {
      tenantId: 'tenant-1',
      requestId: 'nonexistent',
      decision: 'approved',
      decidedBy: 'user-1',
    });

    expect(result.ok).toBe(false);
    expect(result.error).toBe('not_found');
  });

  it('should still succeed if SB publish fails (best-effort)', async () => {
    const deps = createDeps({
      publishToServiceBus: vi.fn().mockRejectedValue(new Error('SB down')),
    });

    const result = await processDecision(deps, {
      tenantId: 'tenant-1',
      requestId: 'approval-1',
      decision: 'approved',
      decidedBy: 'user-1',
    });

    expect(result.ok).toBe(true);
    expect(deps.logger.error).toHaveBeenCalled();
  });
});
