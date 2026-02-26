import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHeartbeatService } from '../../../services/heartbeat/heartbeat-service.js';
import type { HeartbeatServiceDeps } from '../../../services/heartbeat/heartbeat-service.js';

vi.mock('../../../services/heartbeat/system-metrics.js', () => ({
  getSystemMetrics: vi.fn(async () => ({
    cpu_percent: 25,
    memory_percent: 50,
    disk_percent: 60,
    network_bytes: 1000,
    uptime_seconds: 3600,
  })),
}));

function createDeps(overrides: Partial<HeartbeatServiceDeps> = {}): HeartbeatServiceDeps {
  return {
    agentId: 'agent-001',
    tenantId: 'tenant-001',
    intervalMs: 30_000,
    send: vi.fn(async () => {}),
    logger: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    ...overrides,
  };
}

describe('heartbeat-service', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should send heartbeat after interval', async () => {
    const deps = createDeps({ intervalMs: 1000 });
    const service = createHeartbeatService(deps);

    service.start();

    // Advance past interval
    await vi.advanceTimersByTimeAsync(1100);

    expect(deps.send).toHaveBeenCalledWith(
      expect.objectContaining({
        agent_id: 'agent-001',
        timestamp: expect.any(String),
        metrics: expect.objectContaining({
          cpu_percent: expect.any(Number),
          memory_percent: expect.any(Number),
          uptime_seconds: expect.any(Number),
        }),
      }),
    );

    service.stop();
  });

  it('should pause and resume', async () => {
    const deps = createDeps({ intervalMs: 1000 });
    const service = createHeartbeatService(deps);

    service.start();
    await vi.advanceTimersByTimeAsync(1100);
    const callsBeforePause = (deps.send as ReturnType<typeof vi.fn>).mock.calls.length;

    service.pause();
    await vi.advanceTimersByTimeAsync(3000);
    // Should not have sent more while paused
    expect((deps.send as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBeforePause);

    service.resume();
    await vi.advanceTimersByTimeAsync(1100);
    expect((deps.send as ReturnType<typeof vi.fn>).mock.calls.length).toBeGreaterThan(callsBeforePause);

    service.stop();
  });

  it('should stop and not send more heartbeats', async () => {
    const deps = createDeps({ intervalMs: 1000 });
    const service = createHeartbeatService(deps);

    service.start();
    await vi.advanceTimersByTimeAsync(1100);

    service.stop();
    const callsAfterStop = (deps.send as ReturnType<typeof vi.fn>).mock.calls.length;

    await vi.advanceTimersByTimeAsync(5000);
    expect((deps.send as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsAfterStop);
  });

  it('should continue working after send failure', async () => {
    let callCount = 0;
    const deps = createDeps({
      intervalMs: 1000,
      send: vi.fn(async () => {
        callCount++;
        if (callCount === 1) throw new Error('Service Bus unavailable');
      }),
    });
    const service = createHeartbeatService(deps);

    service.start();

    // First tick - fails
    await vi.advanceTimersByTimeAsync(1100);
    expect(deps.logger.warn).toHaveBeenCalled();

    // Second tick - should still attempt
    await vi.advanceTimersByTimeAsync(1100);
    expect(deps.send).toHaveBeenCalledTimes(2);

    service.stop();
  });
});
