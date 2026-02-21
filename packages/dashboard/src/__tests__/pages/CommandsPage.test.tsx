import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CommandsPage } from '../../pages/commands/CommandsPage.js';

afterEach(cleanup);

vi.mock('../../hooks/useAgents.js', () => ({
  useAgents: () => ({
    agents: [
      { id: '1', tenant_id: 't1', name: 'srv1', fingerprint: 'fp1', status: 'online', version: '1.0', os: 'Linux', hostname: 'h1', last_heartbeat_at: null, registered_at: '2026-01-01' },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

vi.mock('../../hooks/useCommands.js', () => ({
  useCommands: () => ({
    activeCommands: [],
    history: [],
    historyLoading: false,
    submitting: false,
    submitCommand: vi.fn(),
    submitBulk: vi.fn(),
    loadHistory: vi.fn(),
  }),
}));

describe('CommandsPage', () => {
  it('should render command form and history sections', () => {
    render(<MemoryRouter><CommandsPage /></MemoryRouter>);
    expect(screen.getByText(/send command/i)).toBeDefined();
    expect(screen.getByText(/history/i)).toBeDefined();
  });
});
