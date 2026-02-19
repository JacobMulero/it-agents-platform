import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AgentsTable } from '../../../components/agents/AgentsTable.js';
import type { AgentInfo } from '@it-agents/shared';

afterEach(cleanup);

const agents: AgentInfo[] = [
  {
    id: '1', tenant_id: 't1', name: 'web-server-1', fingerprint: 'fp1',
    status: 'online' as AgentInfo['status'], version: '1.0.0', os: 'Linux',
    hostname: 'web1.example.com', last_heartbeat_at: new Date().toISOString(), registered_at: '2026-01-01',
  },
  {
    id: '2', tenant_id: 't1', name: 'db-server-1', fingerprint: 'fp2',
    status: 'offline' as AgentInfo['status'], version: '1.0.0', os: 'Windows',
    hostname: 'db1.example.com', last_heartbeat_at: null, registered_at: '2026-01-01',
  },
];

describe('AgentsTable', () => {
  it('should render rows with agent data', () => {
    render(<AgentsTable agents={agents} onAgentClick={() => {}} />);
    expect(screen.getByText('web-server-1')).toBeDefined();
    expect(screen.getByText('db-server-1')).toBeDefined();
    expect(screen.getByText('web1.example.com')).toBeDefined();
    expect(screen.getByText('Linux')).toBeDefined();
    expect(screen.getByText('Windows')).toBeDefined();
  });

  it('should call onAgentClick with agent id on row click', () => {
    const onAgentClick = vi.fn();
    render(<AgentsTable agents={agents} onAgentClick={onAgentClick} />);
    fireEvent.click(screen.getByText('web-server-1'));
    expect(onAgentClick).toHaveBeenCalledWith('1');
  });
});
