import { describe, it, expect, vi, beforeEach } from 'vitest';
import { DatabaseCheck } from '../../../health/checks/database-check.js';

describe('DatabaseCheck', () => {
  const mockPool = {
    query: vi.fn(),
    totalCount: 5,
    idleCount: 3,
    waitingCount: 0,
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return healthy when DB responds to SELECT 1', async () => {
    mockPool.query.mockResolvedValue({ rows: [{ '?column?': 1 }] });

    const check = new DatabaseCheck({ pool: mockPool as any });
    const result = await check.execute();

    expect(result.name).toBe('database');
    expect(result.status).toBe('healthy');
    expect(result.latency_ms).toBeGreaterThanOrEqual(0);
    expect(result.details).toEqual({
      total_connections: 5,
      idle_connections: 3,
      waiting_requests: 0,
    });
  });

  it('should return unhealthy when DB query fails', async () => {
    mockPool.query.mockRejectedValue(new Error('Connection refused'));

    const check = new DatabaseCheck({ pool: mockPool as any });
    const result = await check.execute();

    expect(result.name).toBe('database');
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBe('Connection refused');
    expect(result.latency_ms).toBeGreaterThanOrEqual(0);
  });

  it('should return unhealthy when DB query exceeds timeout', async () => {
    mockPool.query.mockImplementation(
      () => new Promise((resolve) => setTimeout(resolve, 10000)),
    );

    const check = new DatabaseCheck({ pool: mockPool as any, timeoutMs: 50 });
    const result = await check.execute();

    expect(result.name).toBe('database');
    expect(result.status).toBe('unhealthy');
    expect(result.error).toContain('timeout');
  });
});
