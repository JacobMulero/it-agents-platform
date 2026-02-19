import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { AgentDetailPage } from '../../pages/agents/AgentDetailPage.js';

afterEach(cleanup);

const mockUseAgent = vi.fn();
const mockUseAgentMetrics = vi.fn();

vi.mock('../../hooks/useAgent.js', () => ({
  useAgent: (...args: unknown[]) => mockUseAgent(...args),
}));

vi.mock('../../hooks/useAgentMetrics.js', () => ({
  useAgentMetrics: (...args: unknown[]) => mockUseAgentMetrics(...args),
}));

function renderWithRouter(agentId = 'agent-1') {
  return render(
    <MemoryRouter initialEntries={[`/agents/${agentId}`]}>
      <Routes>
        <Route path="/agents/:id" element={<AgentDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('AgentDetailPage', () => {
  it('should render agent info when loaded', async () => {
    mockUseAgent.mockReturnValue({
      agent: {
        id: 'agent-1', tenant_id: 't1', name: 'web-server-01', fingerprint: 'fp1',
        status: 'online', version: '1.2.3', os: 'Ubuntu', hostname: 'web1',
        last_heartbeat_at: null, registered_at: '2026-01-01',
      },
      loading: false,
      error: null,
    });
    mockUseAgentMetrics.mockReturnValue({
      metrics: { cpu: [], memory: [], disk: [], network: [] },
      range: '24h',
      setRange: vi.fn(),
    });

    renderWithRouter();
    await waitFor(() => expect(screen.getByText('web-server-01')).toBeDefined());
  });

  it('should show loading state', () => {
    mockUseAgent.mockReturnValue({ agent: null, loading: true, error: null });
    mockUseAgentMetrics.mockReturnValue({
      metrics: { cpu: [], memory: [], disk: [], network: [] },
      range: '24h',
      setRange: vi.fn(),
    });

    renderWithRouter();
    expect(screen.getByText(/loading/i)).toBeDefined();
  });

  it('should show error when agent not found', () => {
    mockUseAgent.mockReturnValue({ agent: null, loading: false, error: 'Not found' });
    mockUseAgentMetrics.mockReturnValue({
      metrics: { cpu: [], memory: [], disk: [], network: [] },
      range: '24h',
      setRange: vi.fn(),
    });

    renderWithRouter();
    expect(screen.getByText(/not found|error/i)).toBeDefined();
  });
});
