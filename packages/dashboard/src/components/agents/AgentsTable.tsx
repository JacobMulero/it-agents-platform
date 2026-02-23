import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentsTableProps {
  agents: AgentInfo[];
  onAgentClick: (id: string) => void;
}

export function AgentsTable({ agents, onAgentClick }: AgentsTableProps) {
  return (
    <table role="grid">
      <thead>
        <tr>
          <th scope="col">Status</th>
          <th scope="col">Name</th>
          <th scope="col">Hostname</th>
          <th scope="col">OS</th>
          <th scope="col">Groups</th>
          <th scope="col">Last Heartbeat</th>
          <th scope="col">Version</th>
        </tr>
      </thead>
      <tbody>
        {agents.map((agent) => (
          <tr
            key={agent.id}
            onClick={() => onAgentClick(agent.id)}
            className="cursor-pointer"
          >
            <td><AgentStatusBadge status={agent.status} /></td>
            <td className="font-medium">{agent.name}</td>
            <td className="font-mono text-sm">{agent.hostname}</td>
            <td>{agent.os}</td>
            <td>
              {agent.groups && agent.groups.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {agent.groups.map((group) => (
                    <span
                      key={group.id}
                      className="px-2 py-0.5 text-xs rounded-full bg-slate-800 text-slate-200 border border-slate-700"
                    >
                      {group.name}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="text-slate-500 text-sm">—</span>
              )}
            </td>
            <td>{agent.last_heartbeat_at ?? '—'}</td>
            <td className="font-mono text-sm">{agent.version}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
