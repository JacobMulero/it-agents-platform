import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentInfoCardProps {
  agent: AgentInfo;
}

export function AgentInfoCard({ agent }: AgentInfoCardProps) {
  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <div className="flex justify-between items-center mb-3">
        <h2 className="text-xl font-bold text-slate-100">{agent.name}</h2>
        <AgentStatusBadge status={agent.status} />
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-slate-400">Hostname</dt><dd className="text-slate-200">{agent.hostname}</dd>
        <dt className="text-slate-400">OS</dt><dd className="text-slate-200">{agent.os}</dd>
        <dt className="text-slate-400">Version</dt><dd className="text-slate-200">{agent.version}</dd>
        <dt className="text-slate-400">Registered</dt><dd className="text-slate-200">{new Date(agent.registered_at).toLocaleDateString()}</dd>
      </dl>
    </div>
  );
}
