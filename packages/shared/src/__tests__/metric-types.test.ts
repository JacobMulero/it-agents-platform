import { describe, it, expect } from 'vitest';
import type {
  MetricPayload,
  MetricBatch,
  MetricType,
} from '@it-agents/shared';

describe('Metric types', () => {
  it('MetricPayload should contain name, value and type', () => {
    const metric: MetricPayload = {
      agent_id: 'agent-001',
      name: 'disk_usage_percent',
      value: 78.5,
      type: 'gauge',
      timestamp: '2026-02-15T12:00:00Z',
      labels: { mount: '/dev/sda1' },
    };
    expect(metric.type).toBe('gauge');
  });

  it('MetricBatch should contain multiple metrics', () => {
    const batch: MetricBatch = {
      agent_id: 'agent-001',
      timestamp: '2026-02-15T12:00:00Z',
      metrics: [
        { name: 'cpu_percent', value: 45.2, type: 'gauge' },
        { name: 'requests_total', value: 1234, type: 'counter' },
      ],
    };
    expect(batch.metrics).toHaveLength(2);
  });

  it('MetricType should be a restricted union', () => {
    const types: MetricType[] = ['gauge', 'counter', 'histogram'];
    expect(types).toHaveLength(3);
  });
});
