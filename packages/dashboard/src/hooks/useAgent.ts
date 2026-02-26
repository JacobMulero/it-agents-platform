import { useState, useEffect, useCallback } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { useApiClient } from './useApiClient.js';

interface UseAgentResult {
  agent: AgentInfo | null;
  loading: boolean;
  error: string | null;
  updateName: (name: string) => Promise<void>;
}

export function useAgent(agentId: string): UseAgentResult {
  const api = useApiClient();
  const [agent, setAgent] = useState<AgentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    api.get<{ data: AgentInfo }>(`/agents/${agentId}`)
      .then((response) => { if (!cancelled) setAgent(response.data); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Unknown error'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [agentId, api]);

  const updateName = useCallback(async (name: string) => {
    await api.patch(`/agents/${agentId}`, { name });
    setAgent((prev) => prev ? { ...prev, name } : prev);
  }, [agentId, api]);

  return { agent, loading, error, updateName };
}
