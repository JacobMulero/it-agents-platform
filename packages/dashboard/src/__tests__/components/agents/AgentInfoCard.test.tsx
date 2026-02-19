import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AgentInfoCard } from '../../../components/agents/AgentInfoCard.js';
import type { AgentInfo } from '@it-agents/shared';

afterEach(cleanup);

const agent: AgentInfo = {
  id: '1',
  tenant_id: 't1',
  name: 'web-server-01',
  fingerprint: 'fp1',
  status: 'online',
  version: '1.2.3',
  os: 'Ubuntu 22.04',
  hostname: 'web1.example.com',
  last_heartbeat_at: new Date().toISOString(),
  registered_at: '2026-01-15T10:00:00Z',
};

describe('AgentInfoCard', () => {
  it('should render agent name, hostname, OS, version and status badge', () => {
    render(<AgentInfoCard agent={agent} />);
    expect(screen.getByText('web-server-01')).toBeDefined();
    expect(screen.getByText('web1.example.com')).toBeDefined();
    expect(screen.getByText('Ubuntu 22.04')).toBeDefined();
    expect(screen.getByText('1.2.3')).toBeDefined();
    expect(screen.getByText('Online')).toBeDefined();
  });
});
