import { useParams, useNavigate } from 'react-router-dom';
import { useAgent } from '../../hooks/useAgent.js';
import { useAgentMetrics } from '../../hooks/useAgentMetrics.js';
import { AgentInfoCard } from '../../components/agents/AgentInfoCard.js';
import { AgentMetricsPanel } from '../../components/agents/AgentMetricsPanel.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { ErrorState } from '../../components/shared/ErrorState.js';

export function AgentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { agent, loading, error, updateName } = useAgent(id!);
  const { metrics, range, setRange } = useAgentMetrics(id!);

  if (loading) {
    return <LoadingSpinner />;
  }

  if (error || !agent) {
    return (
      <ErrorState
        message={error ?? 'Agent not found'}
        onRetry={() => navigate('/agents')}
      />
    );
  }

  return (
    <div>
      <button onClick={() => navigate('/agents')} className="text-sm text-slate-400 hover:text-slate-200 mb-4 inline-block transition-colors">
        &larr; Back to agents
      </button>
      <AgentInfoCard agent={agent} onNameChange={updateName} />
      <div className="mt-6">
        <AgentMetricsPanel metrics={metrics} range={range} onRangeChange={setRange} />
      </div>
    </div>
  );
}
