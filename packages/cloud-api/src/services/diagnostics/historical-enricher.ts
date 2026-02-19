import type { DiagnosticReport, HistoricalContext, TrendDirection } from '@it-agents/shared';

export interface MetricDataPoint {
  metric_name: string;
  value: number;
  timestamp: string;
}

export interface HistoricalEnricherDeps {
  getRecentMetrics: (tenantId: string, agentId: string) => Promise<MetricDataPoint[]>;
  getRecentAlerts: (tenantId: string, agentId: string) => Promise<string[]>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class HistoricalEnricher {
  constructor(private readonly deps: HistoricalEnricherDeps) {}

  async enrich(
    report: DiagnosticReport,
    tenantId: string,
    agentId: string,
  ): Promise<DiagnosticReport> {
    const [metrics, alerts] = await Promise.all([
      this.deps.getRecentMetrics(tenantId, agentId),
      this.deps.getRecentAlerts(tenantId, agentId),
    ]);

    if (metrics.length === 0 && alerts.length === 0) {
      return report;
    }

    const trend = this.calculateTrend(metrics);

    const historicalContext: HistoricalContext = {
      metrics_summary: metrics.map((m) => ({
        metric_name: m.metric_name,
        value: m.value,
        timestamp: m.timestamp,
      })),
      trend,
      recent_alerts: alerts,
    };

    return { ...report, historical_context: historicalContext };
  }

  private calculateTrend(metrics: MetricDataPoint[]): TrendDirection {
    if (metrics.length < 2) return 'stable';

    const sorted = [...metrics].sort(
      (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime(),
    );

    const firstValue = sorted[0].value;
    const lastValue = sorted[sorted.length - 1].value;
    const changePercent = ((lastValue - firstValue) / (firstValue || 1)) * 100;

    if (changePercent > 20) return 'worsening';
    if (changePercent < -20) return 'improving';
    return 'stable';
  }
}
