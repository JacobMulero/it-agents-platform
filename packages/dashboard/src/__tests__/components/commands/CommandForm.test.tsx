import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { CommandForm } from '../../../components/commands/CommandForm.js';

afterEach(cleanup);

const mockAgent = {
  id: '1', tenant_id: 't1', name: 'srv1', fingerprint: 'fp1',
  status: 'online' as const, version: '1.0', os: 'Linux',
  hostname: 'h1', last_heartbeat_at: null, registered_at: '2026-01-01',
};

describe('CommandForm', () => {
  it('should have execute button disabled without agent or command', () => {
    render(<CommandForm agents={[]} selectedAgents={[]} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    const btn = screen.getByText(/execute/i);
    expect(btn.hasAttribute('disabled')).toBe(true);
  });

  it('should call onSubmit with command and agent ids', () => {
    const onSubmit = vi.fn();
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={onSubmit} />);

    const textarea = screen.getByPlaceholderText(/command/i);
    fireEvent.change(textarea, { target: { value: 'uptime' } });

    const btn = screen.getByText(/execute/i);
    fireEvent.click(btn);

    expect(onSubmit).toHaveBeenCalledWith({ agentIds: ['1'], command: 'uptime', timeout: 60, type: 'command' });
  });

  it('renders execution type toggle with Comando and Prompt IA buttons', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    expect(screen.getByText('Comando')).toBeDefined();
    expect(screen.getByText('Prompt IA')).toBeDefined();
  });

  it('default execution type is command', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    const cmdBtn = screen.getByText('Comando');
    expect(cmdBtn.className).toContain('bg-blue-600');
  });

  it('clicking Prompt IA changes placeholder text', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    fireEvent.click(screen.getByText('Prompt IA'));
    expect(screen.getByPlaceholderText(/prompt/i)).toBeDefined();
  });

  it('hides pipe restriction note in prompt mode', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    expect(screen.getByText(/pipes/i)).toBeDefined();
    fireEvent.click(screen.getByText('Prompt IA'));
    expect(screen.queryByText(/pipes/i)).toBeNull();
  });

  it('sets default timeout to 120 in prompt mode', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    fireEvent.click(screen.getByText('Prompt IA'));
    const input = screen.getByDisplayValue('120');
    expect(input).toBeDefined();
  });

  it('submit in prompt mode includes type: prompt', () => {
    const onSubmit = vi.fn();
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={onSubmit} />);

    fireEvent.click(screen.getByText('Prompt IA'));
    const textarea = screen.getByPlaceholderText(/prompt/i);
    fireEvent.change(textarea, { target: { value: 'Analyze server health' } });
    fireEvent.click(screen.getByText(/execute/i));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'prompt', command: 'Analyze server health' }),
    );
  });

  it('submit in command mode includes type: command', () => {
    const onSubmit = vi.fn();
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={onSubmit} />);

    const textarea = screen.getByPlaceholderText(/command/i);
    fireEvent.change(textarea, { target: { value: 'uptime' } });
    fireEvent.click(screen.getByText(/execute/i));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'command' }),
    );
  });

  it('execute button is purple in prompt mode', () => {
    render(<CommandForm agents={[mockAgent]} selectedAgents={['1']} onSelectedAgentsChange={() => {}} onSubmit={() => {}} />);
    fireEvent.click(screen.getByText('Prompt IA'));
    const textarea = screen.getByPlaceholderText(/prompt/i);
    fireEvent.change(textarea, { target: { value: 'test' } });
    const btn = screen.getByText(/execute/i);
    expect(btn.className).toContain('bg-purple-600');
  });
});
