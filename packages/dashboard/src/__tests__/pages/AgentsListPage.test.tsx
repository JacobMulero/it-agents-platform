import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AgentsListPage } from '../../pages/agents/AgentsListPage.js';

afterEach(cleanup);

const mockFetchAgents = vi.fn();

vi.mock('../../hooks/useAgents.js', () => ({
  useAgents: () => mockFetchAgents(),
}));

describe('AgentsListPage', () => {
  it('should show loading state initially', () => {
    mockFetchAgents.mockReturnValue({ agents: [], loading: true, error: null, refetch: vi.fn() });
    render(<MemoryRouter><AgentsListPage /></MemoryRouter>);
    expect(screen.getByText(/loading/i)).toBeDefined();
  });

  it('should show agents table when data loaded', async () => {
    mockFetchAgents.mockReturnValue({
      agents: [
        { id: '1', tenant_id: 't1', name: 'server-1', fingerprint: 'fp1', status: 'online', version: '1.0', os: 'Linux', hostname: 'srv1', last_heartbeat_at: null, registered_at: '2026-01-01' },
      ],
      loading: false,
      error: null,
      refetch: vi.fn(),
    });

    render(<MemoryRouter><AgentsListPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText('server-1')).toBeDefined());
  });

  it('should show empty state when no agents', () => {
    mockFetchAgents.mockReturnValue({ agents: [], loading: false, error: null, refetch: vi.fn() });
    render(<MemoryRouter><AgentsListPage /></MemoryRouter>);
    expect(screen.getByText(/no.*agent/i)).toBeDefined();
  });

  it('should show error state on fetch failure', () => {
    mockFetchAgents.mockReturnValue({ agents: [], loading: false, error: 'Network error', refetch: vi.fn() });
    render(<MemoryRouter><AgentsListPage /></MemoryRouter>);
    expect(screen.getByText(/error/i)).toBeDefined();
  });
});
