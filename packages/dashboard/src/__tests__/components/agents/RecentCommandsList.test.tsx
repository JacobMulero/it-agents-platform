import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { RecentCommandsList } from '../../../components/agents/RecentCommandsList.js';

afterEach(cleanup);

describe('RecentCommandsList', () => {
  it('should render commands with status', () => {
    const commands = [
      { id: '1', command: 'uptime', status: 'success', created_at: new Date().toISOString(), duration_ms: 1200 },
      { id: '2', command: 'df -h', status: 'failure', created_at: new Date().toISOString(), duration_ms: 500 },
    ];
    render(<RecentCommandsList commands={commands} />);
    expect(screen.getByText('uptime')).toBeDefined();
    expect(screen.getByText('df -h')).toBeDefined();
  });

  it('should show empty message when no commands', () => {
    render(<RecentCommandsList commands={[]} />);
    expect(screen.getByText(/no commands/i)).toBeDefined();
  });
});
