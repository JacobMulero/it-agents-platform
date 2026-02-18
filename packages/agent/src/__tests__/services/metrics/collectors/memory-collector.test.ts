import { describe, it, expect, beforeEach } from 'vitest';
import { MemoryCollector } from '../../../../services/metrics/collectors/memory-collector.js';

const CTX = { agentId: 'agent-test', tenantId: 'tenant-test' };

describe('MemoryCollector', () => {
  let collector: MemoryCollector;

  beforeEach(() => {
    collector = new MemoryCollector(CTX);
  });

  it('should return memory.used_bytes, memory.free_bytes, memory.total_bytes with source native', async () => {
    const samples = await collector.collect();
    const names = samples.map((s) => s.name);
    expect(names).toContain('memory.used_bytes');
    expect(names).toContain('memory.free_bytes');
    expect(names).toContain('memory.total_bytes');

    const total = samples.find((s) => s.name === 'memory.total_bytes')!;
    const free = samples.find((s) => s.name === 'memory.free_bytes')!;
    const used = samples.find((s) => s.name === 'memory.used_bytes')!;

    expect(total.source).toBe('native');
    expect(free.source).toBe('native');
    expect(used.source).toBe('native');

    expect(total.value).toBeGreaterThan(0);
    expect(free.value).toBeGreaterThanOrEqual(0);
    expect(used.value).toBeGreaterThanOrEqual(0);
  });

  it('should include memory.usage_percent calculated correctly', async () => {
    const samples = await collector.collect();
    const total = samples.find((s) => s.name === 'memory.total_bytes')!;
    const used = samples.find((s) => s.name === 'memory.used_bytes')!;
    const usagePct = samples.find((s) => s.name === 'memory.usage_percent')!;

    expect(usagePct).toBeDefined();
    expect(usagePct.value).toBeGreaterThanOrEqual(0);
    expect(usagePct.value).toBeLessThanOrEqual(100);

    const expectedPct = (used.value / total.value) * 100;
    expect(usagePct.value).toBeCloseTo(expectedPct, 1);
  });
});
