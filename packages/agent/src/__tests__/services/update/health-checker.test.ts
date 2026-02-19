import { describe, it, expect, vi } from 'vitest';
import { HealthChecker } from '../../../services/update/health-checker.js';
import type { HealthCheckerDeps } from '../../../services/update/health-checker.js';

function createDeps(overrides: Partial<HealthCheckerDeps> = {}): HealthCheckerDeps {
  return {
    isHeartbeatActive: vi.fn().mockReturnValue(true),
    isServiceBusConnected: vi.fn().mockReturnValue(true),
    ...overrides,
  };
}

describe('health-checker', () => {
  it('should return healthy when all checks pass', () => {
    const deps = createDeps();
    const checker = new HealthChecker(deps);

    const result = checker.check();

    expect(result.healthy).toBe(true);
    expect(result.checks.heartbeat).toBe(true);
    expect(result.checks.serviceBus).toBe(true);
  });

  it('should return unhealthy when heartbeat not active', () => {
    const deps = createDeps({ isHeartbeatActive: vi.fn().mockReturnValue(false) });
    const checker = new HealthChecker(deps);

    const result = checker.check();

    expect(result.healthy).toBe(false);
    expect(result.checks.heartbeat).toBe(false);
  });

  it('should return unhealthy when service bus disconnected', () => {
    const deps = createDeps({ isServiceBusConnected: vi.fn().mockReturnValue(false) });
    const checker = new HealthChecker(deps);

    const result = checker.check();

    expect(result.healthy).toBe(false);
    expect(result.checks.serviceBus).toBe(false);
  });
});
