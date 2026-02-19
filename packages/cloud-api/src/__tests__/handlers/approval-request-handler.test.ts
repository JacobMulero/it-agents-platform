import { describe, it, expect, vi, beforeEach } from 'vitest';
import { handleApprovalRequestMessage } from '../../handlers/approval-request-handler.js';
import type { ApprovalRequestHandlerDeps } from '../../handlers/approval-request-handler.js';

function createDeps(overrides: Partial<ApprovalRequestHandlerDeps> = {}): ApprovalRequestHandlerDeps {
  return {
    createApprovalRequest: vi.fn().mockResolvedValue({
      id: 'approval-1',
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      action: 'rm -rf /tmp',
      context: { trigger: 'cron' },
      risk_level: 'high',
      status: 'pending',
      timeout_at: '2026-02-19T01:00:00Z',
      decided_by: null,
      decided_at: null,
      decision_comment: null,
      created_at: '2026-02-19T00:00:00Z',
      updated_at: '2026-02-19T00:00:00Z',
    }),
    emitWsEvent: vi.fn(),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('approval-request-handler', () => {
  it('should create approval request in DB from valid message', async () => {
    const deps = createDeps();
    await handleApprovalRequestMessage(
      {
        body: {
          type: 'approval_request',
          request_id: 'req-1',
          agent_id: 'agent-1',
          tenant_id: 'tenant-1',
          action: 'rm -rf /tmp',
          context: { trigger: 'cron' },
          risk_level: 'high',
          timeout_minutes: 60,
        },
      },
      deps,
    );

    expect(deps.createApprovalRequest).toHaveBeenCalledWith('tenant-1', {
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      action: 'rm -rf /tmp',
      context: { trigger: 'cron' },
      risk_level: 'high',
      timeout_minutes: 60,
    });
  });

  it('should emit WS event after creating request', async () => {
    const deps = createDeps();
    await handleApprovalRequestMessage(
      {
        body: {
          type: 'approval_request',
          request_id: 'req-1',
          agent_id: 'agent-1',
          tenant_id: 'tenant-1',
          action: 'disk-cleanup',
          context: {},
          risk_level: 'medium',
          timeout_minutes: 30,
        },
      },
      deps,
    );

    expect(deps.emitWsEvent).toHaveBeenCalledWith('tenant-1', {
      type: 'approval_requested',
      requestId: 'approval-1',
      agentId: 'agent-1',
      action: 'disk-cleanup',
      riskLevel: 'medium',
      timeout: 30,
      timestamp: expect.any(String),
    });
  });

  it('should log error and not crash on malformed message', async () => {
    const deps = createDeps();
    await handleApprovalRequestMessage({ body: { invalid: true } }, deps);

    expect(deps.logger.error).toHaveBeenCalled();
    expect(deps.createApprovalRequest).not.toHaveBeenCalled();
  });

  it('should log error and not crash on null body', async () => {
    const deps = createDeps();
    await handleApprovalRequestMessage({ body: null }, deps);

    expect(deps.logger.error).toHaveBeenCalled();
    expect(deps.createApprovalRequest).not.toHaveBeenCalled();
  });
});
