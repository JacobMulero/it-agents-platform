import { useCallback, useEffect, useState } from 'react';
import type { OperationalMetricsSummary, OperationalGroupBy, OperationalPeriod } from '@it-agents/shared';
import { useApiClient } from './useApiClient.js';
import { useGroupFilter } from '../contexts/GroupFilterContext.js';

interface UseOperationalMetricsResult {
  data: OperationalMetricsSummary | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useOperationalMetrics(period: OperationalPeriod, groupBy: OperationalGroupBy): UseOperationalMetricsResult {
  const api = useApiClient();
  const { selectedGroup } = useGroupFilter();
  const [data, setData] = useState<OperationalMetricsSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const groupQuery = selectedGroup ? `&group=${encodeURIComponent(selectedGroup)}` : '';
      const res = await api.get<{ data: OperationalMetricsSummary }>(
        `/metrics/operational?period=${period}&group_by=${groupBy}${groupQuery}`,
      );
      setData(res.data ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar metricas');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [api, period, groupBy, selectedGroup]);

  useEffect(() => {
    void fetchMetrics();
  }, [fetchMetrics]);

  return {
    data,
    loading,
    error,
    refetch: () => { void fetchMetrics(); },
  };
}
