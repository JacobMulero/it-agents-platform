import { describe, it, expect, vi, beforeEach } from 'vitest';
import { expireApprovals, startExpirationJob, stopExpirationJob } from '../../jobs/expire-approvals.js';

describe('expire-approvals', () => {
  const mockPool = {
    query: vi.fn(),
  };

  const mockLogger = {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should expire pending requests past timeout', async () => {
    // Advisory lock succeeds
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ pg_try_advisory_lock: true }] })
      // Expire query returns 2 expired
      .mockResolvedValueOnce({ rowCount: 2 })
      // Release lock
      .mockResolvedValueOnce({ rows: [] });

    await expireApprovals({ pool: mockPool as any, logger: mockLogger as any });

    expect(mockPool.query).toHaveBeenCalledTimes(3);
    expect(mockLogger.info).toHaveBeenCalledWith(expect.stringContaining('2'));
  });

  it('should skip when advisory lock not acquired', async () => {
    mockPool.query.mockResolvedValueOnce({ rows: [{ pg_try_advisory_lock: false }] });

    await expireApprovals({ pool: mockPool as any, logger: mockLogger as any });

    expect(mockPool.query).toHaveBeenCalledTimes(1);
    expect(mockLogger.info).not.toHaveBeenCalled();
  });

  it('should log when no approvals expired', async () => {
    mockPool.query
      .mockResolvedValueOnce({ rows: [{ pg_try_advisory_lock: true }] })
      .mockResolvedValueOnce({ rowCount: 0 })
      .mockResolvedValueOnce({ rows: [] });

    await expireApprovals({ pool: mockPool as any, logger: mockLogger as any });

    expect(mockLogger.info).toHaveBeenCalledWith(expect.stringContaining('0'));
  });

  it('should start and stop interval', () => {
    vi.useFakeTimers();
    const handle = startExpirationJob({ pool: mockPool as any, logger: mockLogger as any, intervalMs: 1000 });
    expect(handle).toBeDefined();
    stopExpirationJob(handle);
    vi.useRealTimers();
  });
});
