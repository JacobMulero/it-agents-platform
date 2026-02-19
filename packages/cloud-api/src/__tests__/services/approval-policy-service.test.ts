import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getApprovalPolicy, updateApprovalPolicy } from '../../services/approval-policy-service.js';

describe('approval-policy-service', () => {
  const mockClient = { query: vi.fn(), release: vi.fn() };
  const mockPool = { connect: vi.fn(() => Promise.resolve(mockClient)) };
  const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const mockPublish = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    mockPool.connect.mockResolvedValue(mockClient);
  });

  it('should return default critical-only when tenant has no policy', async () => {
    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // SET rls.tenant_id
      .mockResolvedValueOnce({ rows: [{ settings: {} }] });

    const result = await getApprovalPolicy({
      pool: mockPool as any,
      tenantId: 'tenant-1',
    });
    expect(result.mode).toBe('critical-only');
    expect(result.default_timeout_minutes).toBe(60);
  });

  it('should return stored policy when present', async () => {
    const storedPolicy = { mode: 'always-ask', default_timeout_minutes: 30 };
    mockClient.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ settings: { approval_policy: storedPolicy } }] });

    const result = await getApprovalPolicy({
      pool: mockPool as any,
      tenantId: 'tenant-1',
    });
    expect(result.mode).toBe('always-ask');
    expect(result.default_timeout_minutes).toBe(30);
  });

  it('should update policy in DB and publish to service bus', async () => {
    const newPolicy = { mode: 'autonomous' as const, default_timeout_minutes: 60 };
    mockClient.query
      .mockResolvedValueOnce({ rows: [] }) // SET rls
      .mockResolvedValueOnce({ rows: [{ approval_policy: newPolicy }] }); // UPDATE RETURNING
    mockPublish.mockResolvedValueOnce(undefined);

    const result = await updateApprovalPolicy({
      pool: mockPool as any,
      tenantId: 'tenant-1',
      policy: newPolicy,
      publish: mockPublish,
      logger: mockLogger as any,
    });
    expect(result.mode).toBe('autonomous');
    expect(mockPublish).toHaveBeenCalledOnce();
  });

  it('should save to DB even if service bus publish fails', async () => {
    const newPolicy = { mode: 'critical-only' as const, default_timeout_minutes: 60 };
    mockClient.query
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ approval_policy: newPolicy }] });
    mockPublish.mockRejectedValueOnce(new Error('SB unavailable'));

    const result = await updateApprovalPolicy({
      pool: mockPool as any,
      tenantId: 'tenant-1',
      policy: newPolicy,
      publish: mockPublish,
      logger: mockLogger as any,
    });
    expect(result.mode).toBe('critical-only');
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('Service Bus'));
  });
});
