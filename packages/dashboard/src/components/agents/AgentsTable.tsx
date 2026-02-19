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
            <td>{agent.last_heartbeat_at ?? '—'}</td>
            <td className="font-mono text-sm">{agent.version}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
