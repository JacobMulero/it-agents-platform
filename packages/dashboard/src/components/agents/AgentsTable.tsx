import type { AgentInfo } from '@it-agents/shared';
import { AgentStatusBadge } from './AgentStatusBadge.js';

interface AgentsTableProps {
  agents: AgentInfo[];
  onAgentClick: (id: string) => void;
}

export function AgentsTable({ agents, onAgentClick }: AgentsTableProps) {
  return (
    <table role="grid" className="responsive-table">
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
            <td data-label="Status"><AgentStatusBadge status={agent.status} /></td>
            <td data-label="Name" className="font-medium">{agent.name}</td>
            <td data-label="Hostname" className="font-mono text-sm">{agent.hostname}</td>
            <td data-label="OS">{agent.os}</td>
            <td data-label="Groups">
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
            <td data-label="Last Heartbeat">{agent.last_heartbeat_at ?? '—'}</td>
            <td data-label="Version" className="font-mono text-sm">{agent.version}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
