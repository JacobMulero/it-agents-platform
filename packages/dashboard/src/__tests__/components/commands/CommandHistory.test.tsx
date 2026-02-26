import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CommandHistory } from '../../../components/commands/CommandHistory.js';

afterEach(cleanup);

const commands = [
  { id: '1', command: 'uptime', agentName: 'srv1', status: 'success', created_at: '2026-01-01T10:00:00Z', duration_ms: 1200, output: '10:00 up 15 days', type: 'command' as const },
  { id: '2', command: 'df -h', agentName: 'srv2', status: 'failure', created_at: '2026-01-01T09:00:00Z', duration_ms: 500, output: 'error: permission denied', type: 'prompt' as const },
];

describe('CommandHistory', () => {
  it('should render table with command rows', () => {
    render(<CommandHistory commands={commands} />);
    expect(screen.getByText('uptime')).toBeDefined();
    expect(screen.getByText('df -h')).toBeDefined();
    expect(screen.getByText('srv1')).toBeDefined();
  });

  it('should expand row to show output on click', () => {
    render(<CommandHistory commands={commands} />);
    fireEvent.click(screen.getByText('uptime'));
    expect(screen.getByText('10:00 up 15 days')).toBeDefined();
  });

  it('should show empty message when no commands', () => {
    render(<CommandHistory commands={[]} />);
    expect(screen.getByText(/no commands/i)).toBeDefined();
  });

  it('shows Prompt badge for prompt type entries', () => {
    render(<CommandHistory commands={commands} />);
    expect(screen.getByText('Prompt')).toBeDefined();
  });

  it('shows Shell badge for command type entries', () => {
    render(<CommandHistory commands={commands} />);
    expect(screen.getByText('Shell')).toBeDefined();
  });

  it('defaults to Shell badge when type is undefined', () => {
    const noTypeCommands = [
      { id: '3', command: 'whoami', agentName: 'srv3', status: 'success', created_at: '2026-01-01', duration_ms: 100, output: 'root' },
    ];
    render(<CommandHistory commands={noTypeCommands} />);
    expect(screen.getByText('Shell')).toBeDefined();
  });
});
