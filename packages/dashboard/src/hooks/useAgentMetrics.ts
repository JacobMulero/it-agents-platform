import { useState, useEffect, useCallback } from 'react';
import type { TimeRange } from '../components/agents/TimeRangeSelector.js';
import type { MetricsData } from '../components/agents/AgentMetricsPanel.js';
import type { ChartDataPoint } from '../components/charts/LineChart.js';
import { useApiClient } from './useApiClient.js';

interface UseAgentMetricsResult {
  metrics: MetricsData;
  range: TimeRange;
  setRange: (range: TimeRange) => void;
  error: string | null;
  refetch: () => void;
}

interface MetricQueryResult {
  id: string;
  metric_name: string;
  metric_value: number;
  collected_at: string;
}

const EMPTY_METRICS: MetricsData = { cpu: [], memory: [], disk: [], network: [] };

const RANGE_MS: Record<TimeRange, number> = {
  '1h': 60 * 60 * 1000,
  '6h': 6 * 60 * 60 * 1000,
  '24h': 24 * 60 * 60 * 1000,
  '3d': 3 * 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
};

function toMetricsData(rows: MetricQueryResult[]): MetricsData {
  const result: MetricsData = { cpu: [], memory: [], disk: [], network: [] };
  for (const row of rows) {
    const point: ChartDataPoint = { timestamp: row.collected_at, value: row.metric_value };
    const name = row.metric_name.toLowerCase();
    if (name === 'cpu' || name === 'cpu_percent') result.cpu.push(point);
    else if (name === 'memory' || name === 'memory_percent') result.memory.push(point);
    else if (name === 'disk' || name === 'disk_percent') result.disk.push(point);
    else if (name === 'network' || name === 'network_bytes') result.network.push(point);
  }
  return result;
}

export function useAgentMetrics(agentId: string): UseAgentMetricsResult {
  const api = useApiClient();
  const [metrics, setMetrics] = useState<MetricsData>(EMPTY_METRICS);
  const [range, setRange] = useState<TimeRange>('24h');
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setError(null);
    try {
      const from = new Date(Date.now() - RANGE_MS[range]).toISOString();
      const response = await api.get<{ data: MetricQueryResult[]; meta: unknown }>(
        `/agents/${agentId}/metrics?from=${encodeURIComponent(from)}`,
      );
      setMetrics(toMetricsData(response.data));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar métricas');
      setMetrics(EMPTY_METRICS);
    }
  }, [agentId, range, api]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  return { metrics, range, setRange, error, refetch: () => { void fetchMetrics(); } };
}
