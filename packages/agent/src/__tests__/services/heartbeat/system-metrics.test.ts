import { describe, it, expect } from 'vitest';
import { getSystemMetrics } from '../../../services/heartbeat/system-metrics.js';

describe('system-metrics', { timeout: 15_000 }, () => {
  it('should return metrics with valid ranges', async () => {
    const metrics = await getSystemMetrics();

    expect(metrics.cpu_percent).toBeGreaterThanOrEqual(0);
    expect(metrics.cpu_percent).toBeLessThanOrEqual(100);
    expect(metrics.memory_percent).toBeGreaterThanOrEqual(0);
    expect(metrics.memory_percent).toBeLessThanOrEqual(100);
    expect(metrics.uptime_seconds).toBeGreaterThan(0);
  });

  it('should not return NaN values', async () => {
    const metrics = await getSystemMetrics();

    expect(Number.isNaN(metrics.cpu_percent)).toBe(false);
    expect(Number.isNaN(metrics.memory_percent)).toBe(false);
    expect(Number.isNaN(metrics.uptime_seconds)).toBe(false);
  });

  it('should return disk_percent between 0 and 100', async () => {
    const metrics = await getSystemMetrics();

    expect(metrics.disk_percent).toBeGreaterThanOrEqual(0);
    expect(metrics.disk_percent).toBeLessThanOrEqual(100);
    expect(Number.isNaN(metrics.disk_percent)).toBe(false);
  });

  it('should return network_bytes as non-negative number', async () => {
    const metrics = await getSystemMetrics();

    expect(metrics.network_bytes).toBeGreaterThanOrEqual(0);
    expect(Number.isNaN(metrics.network_bytes)).toBe(false);
  });
});
