import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { HomePage } from '../../pages/home/HomePage.js';

afterEach(cleanup);

vi.mock('../../hooks/useAgents.js', () => ({
  useAgents: () => ({
    agents: [
      { id: '1', tenant_id: 't1', name: 'srv1', fingerprint: 'fp1', status: 'online', version: '1.0', os: 'Linux', hostname: 'h1', last_heartbeat_at: null, registered_at: '2026-01-01' },
      { id: '2', tenant_id: 't1', name: 'srv2', fingerprint: 'fp2', status: 'offline', version: '1.0', os: 'Linux', hostname: 'h2', last_heartbeat_at: null, registered_at: '2026-01-01' },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue({ data: [], meta: { total: 0 } }),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  }),
}));

describe('HomePage', () => {
  it('should render summary cards with agent counts', () => {
    render(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(screen.getByText('Total Agents')).toBeDefined();
    expect(screen.getByText('2')).toBeDefined();
  });

  it('should render health overview', () => {
    render(<MemoryRouter><HomePage /></MemoryRouter>);
    expect(screen.getByText(/health/i)).toBeDefined();
  });
});
