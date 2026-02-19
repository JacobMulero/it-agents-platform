import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentInfoCardProps {
  agent: AgentInfo;
}

export function AgentInfoCard({ agent }: AgentInfoCardProps) {
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{agent.name}</h2>
        <AgentStatusBadge status={agent.status} />
      </div>
      <dl style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '4px 16px', margin: 0 }}>
        <dt>Hostname</dt><dd>{agent.hostname}</dd>
        <dt>OS</dt><dd>{agent.os}</dd>
        <dt>Version</dt><dd>{agent.version}</dd>
        <dt>Registered</dt><dd>{new Date(agent.registered_at).toLocaleDateString()}</dd>
      </dl>
    </div>
  );
}
