import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ApprovalRequester } from '../../../services/approval/approval-requester.js';

describe('approval-requester', () => {
  const mockSend = vi.fn();
  const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  let requester: ApprovalRequester;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    requester = new ApprovalRequester({
      send: mockSend,
      logger: mockLogger as any,
      agentId: 'agent-1',
      tenantId: 'tenant-1',
    });
  });

  afterEach(() => {
    requester.dispose();
    vi.useRealTimers();
  });

  it('should send approval request message via service bus', async () => {
    mockSend.mockResolvedValueOnce(undefined);
    const promise = requester.requestApproval({
      action: 'rm -rf /tmp',
      context: { trigger: 'cron' },
      riskLevel: 'high',
      timeoutMinutes: 5,
    });
    await vi.advanceTimersByTimeAsync(0); // flush async send

    expect(mockSend).toHaveBeenCalledOnce();
    const msg = mockSend.mock.calls[0][0];
    expect(msg.type).toBe('approval_request');
    expect(msg.action).toBe('rm -rf /tmp');
    expect(msg.risk_level).toBe('high');
    expect(msg.request_id).toBeDefined();

    requester.receiveDecision(msg.request_id, { decision: 'approved', decided_by: 'user-1' });
    const result = await promise;
    expect(result.decision).toBe('approved');
  });

  it('should resolve with approved when decision received', async () => {
    mockSend.mockResolvedValueOnce(undefined);
    const promise = requester.requestApproval({
      action: 'test',
      context: {},
      riskLevel: 'medium',
      timeoutMinutes: 60,
    });
    await vi.advanceTimersByTimeAsync(0);
    const requestId = mockSend.mock.calls[0][0].request_id;
    requester.receiveDecision(requestId, { decision: 'approved', decided_by: 'admin' });
    const result = await promise;
    expect(result.decision).toBe('approved');
  });

  it('should resolve with rejected when decision received', async () => {
    mockSend.mockResolvedValueOnce(undefined);
    const promise = requester.requestApproval({
      action: 'dangerous',
      context: {},
      riskLevel: 'critical',
      timeoutMinutes: 60,
    });
    await vi.advanceTimersByTimeAsync(0);
    const requestId = mockSend.mock.calls[0][0].request_id;
    requester.receiveDecision(requestId, { decision: 'rejected', decided_by: 'admin', comment: 'Too risky' });
    const result = await promise;
    expect(result.decision).toBe('rejected');
  });

  it('should timeout and resolve with timeout decision', async () => {
    mockSend.mockResolvedValueOnce(undefined);
    const promise = requester.requestApproval({
      action: 'slow',
      context: {},
      riskLevel: 'medium',
      timeoutMinutes: 1,
    });
    await vi.advanceTimersByTimeAsync(0);

    await vi.advanceTimersByTimeAsync(60_001);
    const result = await promise;
    expect(result.decision).toBe('timeout');
  });

  it('should ignore late decision after timeout', async () => {
    mockSend.mockResolvedValueOnce(undefined);
    const promise = requester.requestApproval({
      action: 'test',
      context: {},
      riskLevel: 'low',
      timeoutMinutes: 1,
    });
    await vi.advanceTimersByTimeAsync(0);
    const requestId = mockSend.mock.calls[0][0].request_id;

    await vi.advanceTimersByTimeAsync(60_001);
    await promise;

    requester.receiveDecision(requestId, { decision: 'approved', decided_by: 'admin' });
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('late'));
  });

  it('should handle multiple concurrent requests independently', async () => {
    mockSend.mockResolvedValue(undefined);
    const p1 = requester.requestApproval({ action: 'a1', context: {}, riskLevel: 'low', timeoutMinutes: 60 });
    const p2 = requester.requestApproval({ action: 'a2', context: {}, riskLevel: 'high', timeoutMinutes: 60 });
    await vi.advanceTimersByTimeAsync(0);

    const id1 = mockSend.mock.calls[0][0].request_id;
    const id2 = mockSend.mock.calls[1][0].request_id;
    expect(id1).not.toBe(id2);

    requester.receiveDecision(id1, { decision: 'approved', decided_by: 'u1' });
    requester.receiveDecision(id2, { decision: 'rejected', decided_by: 'u2' });

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1.decision).toBe('approved');
    expect(r2.decision).toBe('rejected');
  });
});
