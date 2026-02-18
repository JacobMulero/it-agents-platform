import { describe, it, expect, vi } from 'vitest';
import { BaseCollector } from '../../../../services/metrics/collectors/base-collector.js';
import type { MetricSample } from '@it-agents/shared';

const SAMPLE: MetricSample = {
  name: 'test.metric',
  value: 42,
  unit: 'count',
  timestamp: new Date().toISOString(),
  agent_id: 'agent-1',
  tenant_id: 'tenant-1',
  source: 'native',
};

class SuccessCollector extends BaseCollector {
  readonly id = 'test-success';
  readonly name = 'Test Success';
  readonly level = 'native' as const;
  protected async collectImpl(): Promise<MetricSample[]> {
    return [SAMPLE];
  }
}

class ThrowingCollector extends BaseCollector {
  readonly id = 'test-throw';
  readonly name = 'Test Throw';
  readonly level = 'ai' as const;
  protected async collectImpl(): Promise<MetricSample[]> {
    throw new Error('collection failed');
  }
}

describe('BaseCollector', () => {
  it('returns samples from collectImpl on success', async () => {
    const collector = new SuccessCollector();
    const result = await collector.collect();
    expect(result).toEqual([SAMPLE]);
  });

  it('returns empty array when collectImpl throws', async () => {
    const collector = new ThrowingCollector();
    const result = await collector.collect();
    expect(result).toEqual([]);
  });

  it('calls onError when collectImpl throws', async () => {
    const collector = new ThrowingCollector();
    const onError = vi.spyOn(collector as any, 'onError');
    await collector.collect();
    expect(onError).toHaveBeenCalledOnce();
    expect(onError.mock.calls[0][0]).toBeInstanceOf(Error);
  });

  it('enabled is true by default', () => {
    const collector = new SuccessCollector();
    expect(collector.enabled).toBe(true);
  });

  it('setEnabled changes enabled state', () => {
    const collector = new SuccessCollector();
    collector.setEnabled(false);
    expect(collector.enabled).toBe(false);
  });

  it('exposes correct id, name, level', () => {
    const collector = new SuccessCollector();
    expect(collector.id).toBe('test-success');
    expect(collector.name).toBe('Test Success');
    expect(collector.level).toBe('native');
  });
});
