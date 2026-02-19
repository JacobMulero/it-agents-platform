import { useState, useEffect, useCallback } from 'react';
import type { ChartDataPoint } from '../components/charts/LineChart.js';
import type { TimeRange } from '../components/agents/TimeRangeSelector.js';
import type { MetricsData } from '../components/agents/AgentMetricsPanel.js';

interface UseAgentMetricsResult {
  metrics: MetricsData;
  range: TimeRange;
  setRange: (range: TimeRange) => void;
}

const EMPTY_METRICS: MetricsData = { cpu: [], memory: [], disk: [], network: [] };

export function useAgentMetrics(agentId: string): UseAgentMetricsResult {
  const [metrics, setMetrics] = useState<MetricsData>(EMPTY_METRICS);
  const [range, setRange] = useState<TimeRange>('24h');

  const fetchMetrics = useCallback(async () => {
    try {
      const res = await fetch(`/api/agents/${agentId}/metrics?range=${range}`);
      if (!res.ok) return;
      const data = (await res.json()) as MetricsData;
      setMetrics(data);
    } catch {
      // silently fail, show empty charts
    }
  }, [agentId, range]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  return { metrics, range, setRange };
}
