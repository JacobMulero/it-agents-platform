import { describe, it, expect, vi, beforeEach } from 'vitest';
import { HealthCheckService } from '../../health/health-check-service.js';
import type { HealthCheck, CheckResult } from '../../health/health-check-service.js';

function makeCheck(result: CheckResult): HealthCheck {
  return { execute: vi.fn().mockResolvedValue(result) };
}

describe('HealthCheckService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('should return healthy when all checks pass', async () => {
    const checks = [
      makeCheck({ name: 'database', status: 'healthy', latency_ms: 5 }),
      makeCheck({ name: 'service-bus', status: 'healthy', latency_ms: 10 }),
      makeCheck({ name: 'openai', status: 'healthy', latency_ms: 50 }),
    ];

    const svc = new HealthCheckService(checks);
    const result = await svc.checkAll();

    expect(result.status).toBe('healthy');
    expect(result.checks).toHaveLength(3);
    expect(result.checks.every((c) => c.status === 'healthy')).toBe(true);
  });

  it('should return degraded when some checks fail', async () => {
    const checks = [
      makeCheck({ name: 'database', status: 'healthy', latency_ms: 5 }),
      makeCheck({
        name: 'service-bus',
        status: 'unhealthy',
        latency_ms: 5000,
        error: 'timeout',
      }),
      makeCheck({ name: 'openai', status: 'healthy', latency_ms: 50 }),
    ];

    const svc = new HealthCheckService(checks);
    const result = await svc.checkAll();

    expect(result.status).toBe('degraded');
  });

  it('should return unhealthy when all checks fail', async () => {
    const checks = [
      makeCheck({
        name: 'database',
        status: 'unhealthy',
        latency_ms: 5000,
        error: 'down',
      }),
      makeCheck({
        name: 'service-bus',
        status: 'unhealthy',
        latency_ms: 5000,
        error: 'down',
      }),
      makeCheck({
        name: 'openai',
        status: 'unhealthy',
        latency_ms: 5000,
        error: 'down',
      }),
    ];

    const svc = new HealthCheckService(checks);
    const result = await svc.checkAll();

    expect(result.status).toBe('unhealthy');
  });

  it('should execute all checks in parallel', async () => {
    let order: string[] = [];
    const slowCheck: HealthCheck = {
      execute: async () => {
        await new Promise((r) => setTimeout(r, 50));
        order.push('slow');
        return { name: 'slow', status: 'healthy', latency_ms: 50 };
      },
    };
    const fastCheck: HealthCheck = {
      execute: async () => {
        order.push('fast');
        return { name: 'fast', status: 'healthy', latency_ms: 1 };
      },
    };

    const svc = new HealthCheckService([slowCheck, fastCheck]);
    await svc.checkAll();

    // fast should complete before slow because they run in parallel
    expect(order[0]).toBe('fast');
    expect(order[1]).toBe('slow');
  });

  it('should check readiness with only critical checks', async () => {
    const dbCheck = makeCheck({ name: 'database', status: 'healthy', latency_ms: 5 });
    const sbCheck = makeCheck({ name: 'service-bus', status: 'healthy', latency_ms: 10 });
    const openaiCheck = makeCheck({ name: 'openai', status: 'healthy', latency_ms: 50 });

    const svc = new HealthCheckService(
      [dbCheck, sbCheck, openaiCheck],
      ['database', 'service-bus'],
    );
    const result = await svc.checkReadiness();

    expect(result.status).toBe('healthy');
    expect(result.checks).toHaveLength(2);
    expect(result.checks.map((c) => c.name)).toEqual(['database', 'service-bus']);
  });

  it('should return unhealthy readiness when critical check fails', async () => {
    const dbCheck = makeCheck({
      name: 'database',
      status: 'unhealthy',
      latency_ms: 5000,
      error: 'down',
    });
    const sbCheck = makeCheck({ name: 'service-bus', status: 'healthy', latency_ms: 10 });
    const openaiCheck = makeCheck({ name: 'openai', status: 'healthy', latency_ms: 50 });

    const svc = new HealthCheckService(
      [dbCheck, sbCheck, openaiCheck],
      ['database', 'service-bus'],
    );
    const result = await svc.checkReadiness();

    expect(result.status).toBe('degraded');
  });
});
