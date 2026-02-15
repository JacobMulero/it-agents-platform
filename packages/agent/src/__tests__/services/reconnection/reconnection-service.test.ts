import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createReconnectionService } from '../../../services/reconnection/reconnection-service.js';
import type { ReconnectionDeps } from '../../../services/reconnection/reconnection-service.js';
import { ConnectionState } from '../../../services/reconnection/connection-state-machine.js';

function createDeps(overrides: Partial<ReconnectionDeps> = {}): ReconnectionDeps {
  return {
    connect: vi.fn(async () => {}),
    heartbeat: { pause: vi.fn(), resume: vi.fn() },
    sendStatusReport: vi.fn(async () => {}),
    requestPendingCommands: vi.fn(async () => {}),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    maxRetries: 3,
    baseDelayMs: 100,
    capDelayMs: 500,
    jitterMaxMs: 0, // No jitter for deterministic tests
    ...overrides,
  };
}

describe('reconnection-service', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should pause heartbeat on disconnect and transition to reconnecting', () => {
    const deps = createDeps();
    const service = createReconnectionService(deps);

    // Don't await - just trigger
    service.handleDisconnect();

    expect(deps.heartbeat.pause).toHaveBeenCalled();
    expect(service.stateMachine.state).toBe(ConnectionState.Reconnecting);
  });

  it('should reconnect with backoff delays', async () => {
    let connectAttempt = 0;
    const deps = createDeps({
      connect: vi.fn(async () => {
        connectAttempt++;
        if (connectAttempt < 3) throw new Error('connection failed');
      }),
    });
    const service = createReconnectionService(deps);

    const promise = service.handleDisconnect();

    // Advance through 3 attempts: 100ms, 200ms, 400ms
    await vi.advanceTimersByTimeAsync(100); // 1st attempt: base=100
    await vi.advanceTimersByTimeAsync(200); // 2nd attempt: base*2=200
    await vi.advanceTimersByTimeAsync(400); // 3rd attempt: base*4=400

    await promise;

    expect(deps.connect).toHaveBeenCalledTimes(3);
    expect(service.stateMachine.state).toBe(ConnectionState.Connected);
  });

  it('should resume heartbeat and send status after successful reconnection', async () => {
    const deps = createDeps();
    const service = createReconnectionService(deps);

    const promise = service.handleDisconnect();

    // First attempt succeeds after baseDelay
    await vi.advanceTimersByTimeAsync(150);
    await promise;

    expect(deps.heartbeat.resume).toHaveBeenCalled();
    expect(deps.sendStatusReport).toHaveBeenCalled();
    expect(deps.requestPendingCommands).toHaveBeenCalled();
    expect(service.stateMachine.state).toBe(ConnectionState.Connected);
  });

  it('should give up after maxRetries and stay disconnected', async () => {
    const deps = createDeps({
      connect: vi.fn(async () => { throw new Error('fail'); }),
      maxRetries: 2,
    });
    const service = createReconnectionService(deps);

    const promise = service.handleDisconnect();

    await vi.advanceTimersByTimeAsync(100); // 1st
    await vi.advanceTimersByTimeAsync(200); // 2nd

    await promise;

    expect(deps.connect).toHaveBeenCalledTimes(2);
    expect(service.stateMachine.state).toBe(ConnectionState.Disconnected);
    expect(deps.heartbeat.resume).not.toHaveBeenCalled();
  });
});
