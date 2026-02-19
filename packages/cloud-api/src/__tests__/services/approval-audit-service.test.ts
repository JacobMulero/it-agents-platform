import { describe, it, expect, vi } from 'vitest';
import { ApprovalAuditService } from '../../services/approval-audit-service.js';
import type { AuditServiceDeps } from '../../services/approval-audit-service.js';

function createDeps() {
  const mockClient = { query: vi.fn().mockResolvedValue({ rows: [{ id: 'audit-1' }] }), release: vi.fn() };
  const deps: AuditServiceDeps = {
    pool: { connect: vi.fn().mockResolvedValue(mockClient) } as any,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
  return { deps, mockClient };
}

const baseRequest = {
  id: 'req-1',
  agent_id: 'agent-1',
  tenant_id: '00000000-0000-0000-0000-000000000001',
  action: 'disk-cleanup',
  context: { trigger: 'cron' },
  risk_level: 'medium' as const,
  status: 'pending' as const,
  timeout_at: '2026-02-19T01:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_comment: null,
  created_at: '2026-02-19T00:00:00Z',
  updated_at: '2026-02-19T00:00:00Z',
};

describe('approval-audit-service', () => {
  it('logCreated should insert request_created event', async () => {
    const { deps, mockClient } = createDeps();
    const service = new ApprovalAuditService(deps);
    await service.logCreated(baseRequest);

    const insertCall = mockClient.query.mock.calls.find((c: any[]) =>
      typeof c[0] === 'string' && c[0].includes('INSERT INTO approval_audit_logs'),
    );
    expect(insertCall).toBeDefined();
    expect(insertCall![1]).toContain('request_created');
  });

  it('logDecision should insert decision_made event with actor', async () => {
    const { deps, mockClient } = createDeps();
    const service = new ApprovalAuditService(deps);
    const decidedRequest = {
      ...baseRequest,
      status: 'approved' as const,
      decided_by: 'user-1',
      decided_at: '2026-02-19T00:30:00Z',
    };
    await service.logDecision(decidedRequest, {
      id: 'user-1',
      email: 'admin@test.local',
      displayName: 'Admin User',
    });

    const insertCall = mockClient.query.mock.calls.find((c: any[]) =>
      typeof c[0] === 'string' && c[0].includes('INSERT INTO approval_audit_logs'),
    );
    expect(insertCall).toBeDefined();
    expect(insertCall![1]).toContain('decision_made');
    expect(insertCall![1]).toContain('admin@test.local');
  });

  it('logExpired should insert request_expired event with no actor', async () => {
    const { deps, mockClient } = createDeps();
    const service = new ApprovalAuditService(deps);
    const expiredRequest = { ...baseRequest, status: 'expired' as const };
    await service.logExpired(expiredRequest);

    const insertCall = mockClient.query.mock.calls.find((c: any[]) =>
      typeof c[0] === 'string' && c[0].includes('INSERT INTO approval_audit_logs'),
    );
    expect(insertCall).toBeDefined();
    expect(insertCall![1]).toContain('request_expired');
    // actor_id should be null (index 3 in params array)
    expect(insertCall![1][3]).toBeNull();
  });
});
