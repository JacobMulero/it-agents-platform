import { useState, useEffect, useCallback } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { useApiClient } from './useApiClient.js';
import { useGroupFilter } from '../contexts/GroupFilterContext.js';

interface UseAgentsResult {
  agents: AgentInfo[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useAgents(): UseAgentsResult {
  const api = useApiClient();
  const { selectedGroup } = useGroupFilter();
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAgents = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const groupQuery = selectedGroup ? `?group=${encodeURIComponent(selectedGroup)}` : '';
      const response = await api.get<{ data: AgentInfo[] }>(`/agents${groupQuery}`);
      setAgents(response.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [api, selectedGroup]);

  useEffect(() => {
    void fetchAgents();
  }, [fetchAgents]);

  return { agents, loading, error, refetch: fetchAgents };
}
