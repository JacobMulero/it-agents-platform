import { describe, it, expect, vi } from 'vitest';
import { HistoricalEnricher } from '../../../services/diagnostics/historical-enricher.js';
import type { HistoricalEnricherDeps } from '../../../services/diagnostics/historical-enricher.js';
import type { DiagnosticReport } from '@it-agents/shared';

const baseReport: DiagnosticReport = {
  agent_id: 'agent-1',
  timestamp: '2026-02-19T00:00:00Z',
  duration_ms: 5000,
  model_used: 'claude-sonnet',
  summary: 'System healthy',
  sections: [],
  anomalies: [],
  recommendations: [],
  prompt_used: 'test',
  partial: false,
};

function createDeps(overrides: Partial<HistoricalEnricherDeps> = {}): HistoricalEnricherDeps {
  return {
    getRecentMetrics: vi.fn().mockResolvedValue([
      { metric_name: 'cpu_percent', value: 40, timestamp: '2026-02-19T00:00:00Z' },
      { metric_name: 'cpu_percent', value: 90, timestamp: '2026-02-19T00:30:00Z' },
    ]),
    getRecentAlerts: vi.fn().mockResolvedValue(['High CPU alert at 00:25']),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('historical-enricher', () => {
  it('should enrich report with historical context when metrics exist', async () => {
    const deps = createDeps();
    const enricher = new HistoricalEnricher(deps);
    const result = await enricher.enrich(baseReport, 'tenant-1', 'agent-1');

    expect(result.historical_context).toBeDefined();
    expect(result.historical_context!.metrics_summary).toHaveLength(2);
    expect(result.historical_context!.recent_alerts).toEqual(['High CPU alert at 00:25']);
  });

  it('should return report without historical_context when no metrics', async () => {
    const deps = createDeps({
      getRecentMetrics: vi.fn().mockResolvedValue([]),
      getRecentAlerts: vi.fn().mockResolvedValue([]),
    });
    const enricher = new HistoricalEnricher(deps);
    const result = await enricher.enrich(baseReport, 'tenant-1', 'agent-1');

    expect(result.historical_context).toBeUndefined();
  });

  it('should calculate worsening trend when values increase significantly', async () => {
    const deps = createDeps();
    const enricher = new HistoricalEnricher(deps);
    const result = await enricher.enrich(baseReport, 'tenant-1', 'agent-1');

    expect(result.historical_context!.trend).toBe('worsening');
  });
});
