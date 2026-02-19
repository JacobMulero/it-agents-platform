import { useState, useEffect } from 'react';
import type { AgentInfo } from '@it-agents/shared';

interface UseAgentResult {
  agent: AgentInfo | null;
  loading: boolean;
  error: string | null;
}

export function useAgent(agentId: string): UseAgentResult {
  const [agent, setAgent] = useState<AgentInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);

    fetch(`/api/agents/${agentId}`)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<AgentInfo>;
      })
      .then((data) => { if (!cancelled) setAgent(data); })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : 'Unknown error'); })
      .finally(() => { if (!cancelled) setLoading(false); });

    return () => { cancelled = true; };
  }, [agentId]);

  return { agent, loading, error };
}
