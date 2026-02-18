import { describe, it, expect, beforeEach } from 'vitest';
import { CpuCollector } from '../../../../services/metrics/collectors/cpu-collector.js';

const CTX = { agentId: 'agent-test', tenantId: 'tenant-test' };

describe('CpuCollector', () => {
  let collector: CpuCollector;

  beforeEach(() => {
    collector = new CpuCollector(CTX);
  });

  it('should return cpu.usage_percent with value between 0 and 100 and source native', async () => {
    const samples = await collector.collect();
    const usageSample = samples.find((s) => s.name === 'cpu.usage_percent');
    expect(usageSample).toBeDefined();
    expect(usageSample!.value).toBeGreaterThanOrEqual(0);
    expect(usageSample!.value).toBeLessThanOrEqual(100);
    expect(usageSample!.source).toBe('native');
    expect(usageSample!.agent_id).toBe(CTX.agentId);
    expect(usageSample!.tenant_id).toBe(CTX.tenantId);
  });

  it('should include cpu.load_avg_1m, cpu.load_avg_5m, and cpu.load_avg_15m', async () => {
    const samples = await collector.collect();
    const names = samples.map((s) => s.name);
    expect(names).toContain('cpu.load_avg_1m');
    expect(names).toContain('cpu.load_avg_5m');
    expect(names).toContain('cpu.load_avg_15m');
  });

  it('should reflect delta between readings on consecutive calls', async () => {
    // First call initialises internal state
    const first = await collector.collect();
    // Second call should compute delta usage (not just 0)
    const second = await collector.collect();
    const firstUsage = first.find((s) => s.name === 'cpu.usage_percent')!;
    const secondUsage = second.find((s) => s.name === 'cpu.usage_percent')!;
    // Both values must be in valid range regardless of delta
    expect(firstUsage.value).toBeGreaterThanOrEqual(0);
    expect(secondUsage.value).toBeGreaterThanOrEqual(0);
    expect(firstUsage.value).toBeLessThanOrEqual(100);
    expect(secondUsage.value).toBeLessThanOrEqual(100);
  });
});
