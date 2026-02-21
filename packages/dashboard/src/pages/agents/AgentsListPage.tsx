import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { WsEvent } from '@it-agents/shared';
import { useAgents } from '../../hooks/useAgents.js';
import { useRealtimeEvent } from '../../realtime/useRealtimeEvent.js';
import { AgentsTable } from '../../components/agents/AgentsTable.js';
import { EmptyState } from '../../components/shared/EmptyState.js';
import { ErrorState } from '../../components/shared/ErrorState.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function AgentsListPage() {
  const { agents, loading, error, refetch } = useAgents();
  const navigate = useNavigate();

  // Refresh agent list when agent status changes via WebSocket (B4)
  const handleAgentStatusChanged = useCallback((event: WsEvent) => {
    if (event.type !== 'agent_status_changed') return;
    void refetch();
  }, [refetch]);

  useRealtimeEvent('agent_status_changed', handleAgentStatusChanged);

  if (loading) {
    return <LoadingSpinner />;
  }

  if (error) {
    return <ErrorState message={error} onRetry={refetch} />;
  }

  if (agents.length === 0) {
    return (
      <EmptyState
        title="No agents found"
        subtitle="Register your first agent to start monitoring your infrastructure."
      />
    );
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Agents</h1>
      <AgentsTable agents={agents} onAgentClick={(id) => navigate(`/agents/${id}`)} />
    </div>
  );
}
