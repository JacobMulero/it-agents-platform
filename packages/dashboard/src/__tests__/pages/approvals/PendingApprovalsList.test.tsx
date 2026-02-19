import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { PendingApprovalsList } from '../../../pages/approvals/PendingApprovalsList.js';

afterEach(cleanup);

const mockRequests = [
  {
    id: 'req-1',
    agent_id: 'a-1',
    agent_name: 'Server-01',
    action: 'rm -rf /tmp',
    risk_level: 'critical' as const,
    status: 'pending' as const,
    timeout_at: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    created_at: '2026-02-19T00:00:00Z',
  },
  {
    id: 'req-2',
    agent_id: 'a-2',
    agent_name: 'Server-02',
    action: 'restart nginx',
    risk_level: 'high' as const,
    status: 'pending' as const,
    timeout_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    created_at: '2026-02-19T00:01:00Z',
  },
];

describe('PendingApprovalsList', () => {
  it('should render approval requests in a table', () => {
    render(
      <PendingApprovalsList
        requests={mockRequests}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.getByText('Server-01')).toBeDefined();
    expect(screen.getByText('Server-02')).toBeDefined();
    expect(screen.getByText('rm -rf /tmp')).toBeDefined();
  });

  it('should show empty state when no requests', () => {
    render(
      <PendingApprovalsList
        requests={[]}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.getByText(/no hay solicitudes/i)).toBeDefined();
  });

  it('should render risk level badges', () => {
    render(
      <PendingApprovalsList
        requests={mockRequests}
        onApprove={() => {}}
        onReject={() => {}}
      />,
    );
    expect(screen.getByText('Critical')).toBeDefined();
    expect(screen.getByText('High')).toBeDefined();
  });
});
