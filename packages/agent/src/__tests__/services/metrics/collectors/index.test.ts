import { describe, it, expect } from 'vitest';
import { createCollectorRegistry } from '../../../../services/metrics/collectors/index.js';
import { BaseCollector } from '../../../../services/metrics/collectors/base-collector.js';
import type { MetricSample } from '@it-agents/shared';

class FakeCollector extends BaseCollector {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly level: 'native' | 'ai' | 'custom' = 'native',
  ) {
    super();
  }
  protected async collectImpl(): Promise<MetricSample[]> {
    return [];
  }
}

describe('createCollectorRegistry', () => {
  it('registers and retrieves a collector', () => {
    const registry = createCollectorRegistry();
    const c = new FakeCollector('c1', 'Collector 1');
    registry.register('c1', c);
    expect(registry.getCollector('c1')).toBe(c);
  });

  it('unregisters a collector', () => {
    const registry = createCollectorRegistry();
    const c = new FakeCollector('c1', 'Collector 1');
    registry.register('c1', c);
    registry.unregister('c1');
    expect(registry.getCollector('c1')).toBeUndefined();
  });

  it('getEnabled returns only enabled collectors', () => {
    const registry = createCollectorRegistry();
    const c1 = new FakeCollector('c1', 'C1');
    const c2 = new FakeCollector('c2', 'C2');
    const c3 = new FakeCollector('c3', 'C3');
    registry.register('c1', c1);
    registry.register('c2', c2);
    registry.register('c3', c3);
    c2.setEnabled(false);
    const enabled = registry.getEnabled();
    expect(enabled).toHaveLength(2);
    expect(enabled.map(c => c.id)).not.toContain('c2');
  });

  it('getAll returns all collectors regardless of enabled state', () => {
    const registry = createCollectorRegistry();
    const c1 = new FakeCollector('c1', 'C1');
    const c2 = new FakeCollector('c2', 'C2');
    registry.register('c1', c1);
    registry.register('c2', c2);
    c1.setEnabled(false);
    expect(registry.getAll()).toHaveLength(2);
  });

  it('returns undefined for unknown collector id', () => {
    const registry = createCollectorRegistry();
    expect(registry.getCollector('nonexistent')).toBeUndefined();
  });
});
