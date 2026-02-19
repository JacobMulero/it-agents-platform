import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CommandForm } from '../../../components/commands/CommandForm.js';

afterEach(cleanup);

describe('CommandForm', () => {
  it('should have execute button disabled without agent or command', () => {
    render(<CommandForm agents={[]} selectedAgents={[]} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    const btn = screen.getByText(/execute/i);
    expect(btn.hasAttribute('disabled')).toBe(true);
  });

  it('should call onSubmit with command and agent ids', () => {
    const onSubmit = vi.fn();
    const agents = [
      { id: '1', tenant_id: 't1', name: 'srv1', fingerprint: 'fp1', status: 'online' as const, version: '1.0', os: 'Linux', hostname: 'h1', last_heartbeat_at: null, registered_at: '2026-01-01' },
    ];
    render(<CommandForm agents={agents} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={onSubmit} />);

    const textarea = screen.getByPlaceholderText(/command/i);
    fireEvent.change(textarea, { target: { value: 'uptime' } });

    const btn = screen.getByText(/execute/i);
    fireEvent.click(btn);

    expect(onSubmit).toHaveBeenCalledWith({ agentIds: ['1'], command: 'uptime', timeout: 60 });
  });
});
