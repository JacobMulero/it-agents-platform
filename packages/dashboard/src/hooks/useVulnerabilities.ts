import { useCallback, useEffect, useState } from 'react';
import type { VulnerabilityListItem, VulnerabilitySeverity } from '@it-agents/shared';
import { useApiClient } from './useApiClient.js';

interface VulnerabilityFilters {
  severity?: VulnerabilitySeverity;
  agentId?: string;
  packageName?: string;
}

interface UseVulnerabilitiesResult {
  data: VulnerabilityListItem[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useVulnerabilities(filters: VulnerabilityFilters = {}): UseVulnerabilitiesResult {
  const api = useApiClient();
  const [data, setData] = useState<VulnerabilityListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchVulnerabilities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filters.severity) params.set('severity', filters.severity);
      if (filters.agentId) params.set('agent_id', filters.agentId);
      if (filters.packageName) params.set('package', filters.packageName);
      const query = params.toString();
      const res = await api.get<{ data: VulnerabilityListItem[] }>(`/vulnerabilities${query ? `?${query}` : ''}`);
      setData(res.data ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al cargar vulnerabilidades');
      setData([]);
    } finally {
      setLoading(false);
    }
  }, [api, filters.severity, filters.agentId, filters.packageName]);

  useEffect(() => {
    void fetchVulnerabilities();
  }, [fetchVulnerabilities]);

  return {
    data,
    loading,
    error,
    refetch: fetchVulnerabilities,
  };
}
