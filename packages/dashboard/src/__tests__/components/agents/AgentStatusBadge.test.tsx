import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { AgentStatusBadge } from '../../../components/agents/AgentStatusBadge.js';

afterEach(cleanup);

describe('AgentStatusBadge', () => {
  it('should render "Online" text for online status', () => {
    render(<AgentStatusBadge status="online" />);
    expect(screen.getByText('Online')).toBeDefined();
  });

  it('should render "Error" text for error status with descriptive aria-label', () => {
    render(<AgentStatusBadge status="error" />);
    expect(screen.getByText('Error')).toBeDefined();
    expect(screen.getByLabelText('Status: Error')).toBeDefined();
  });

  it('should render correct text for all statuses', () => {
    const statuses = [
      { status: 'online', label: 'Online' },
      { status: 'offline', label: 'Offline' },
      { status: 'busy', label: 'Busy' },
      { status: 'error', label: 'Error' },
      { status: 'maintenance', label: 'Maintenance' },
      { status: 'pending', label: 'Pending' },
    ] as const;

    for (const { status, label } of statuses) {
      const { unmount } = render(<AgentStatusBadge status={status} />);
      expect(screen.getByText(label)).toBeDefined();
      unmount();
    }
  });
});
