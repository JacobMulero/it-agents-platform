import { useState, useEffect, useCallback } from 'react';
import type { TimeRange } from '../components/agents/TimeRangeSelector.js';
import type { MetricsData } from '../components/agents/AgentMetricsPanel.js';
import { useApiClient } from './useApiClient.js';

interface UseAgentMetricsResult {
  metrics: MetricsData;
  range: TimeRange;
  setRange: (range: TimeRange) => void;
}

const EMPTY_METRICS: MetricsData = { cpu: [], memory: [], disk: [], network: [] };

export function useAgentMetrics(agentId: string): UseAgentMetricsResult {
  const api = useApiClient();
  const [metrics, setMetrics] = useState<MetricsData>(EMPTY_METRICS);
  const [range, setRange] = useState<TimeRange>('24h');

  const fetchMetrics = useCallback(async () => {
    try {
      const response = await api.get<{ data: MetricsData }>(`/agents/${agentId}/metrics?range=${range}`);
      setMetrics(response.data);
    } catch {
      // silently fail, show empty charts
    }
  }, [agentId, range, api]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  return { metrics, range, setRange };
}
