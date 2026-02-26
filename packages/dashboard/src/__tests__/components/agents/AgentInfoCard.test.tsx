import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { AgentInfoCard } from '../../../components/agents/AgentInfoCard.js';
import type { AgentInfo } from '@it-agents/shared';

afterEach(cleanup);

const agent: AgentInfo = {
  id: '1',
  tenant_id: 't1',
  name: 'web-server-01',
  fingerprint: 'fp1',
  status: 'online',
  version: '1.2.3',
  os: 'Ubuntu 22.04',
  hostname: 'web1.example.com',
  last_heartbeat_at: new Date().toISOString(),
  registered_at: '2026-01-15T10:00:00Z',
};

describe('AgentInfoCard', () => {
  it('should render agent name, hostname, OS, version and status badge', () => {
    render(<AgentInfoCard agent={agent} onNameChange={vi.fn()} />);
    expect(screen.getByText('web-server-01')).toBeDefined();
    expect(screen.getByText('web1.example.com')).toBeDefined();
    expect(screen.getByText('Ubuntu 22.04')).toBeDefined();
    expect(screen.getByText('1.2.3')).toBeDefined();
    expect(screen.getByText('Online')).toBeDefined();
  });

  it('should render registration date in locale format (not "Invalid Date")', () => {
    render(<AgentInfoCard agent={agent} onNameChange={vi.fn()} />);
    const dateText = screen.queryByText('Invalid Date');
    expect(dateText).toBeNull();
  });

  it('should show input when clicking the agent name', () => {
    render(<AgentInfoCard agent={agent} onNameChange={vi.fn()} />);
    fireEvent.click(screen.getByText('web-server-01'));
    const input = screen.getByDisplayValue('web-server-01');
    expect(input).toBeDefined();
    expect(input.tagName).toBe('INPUT');
  });

  it('should call onNameChange with new name on Enter', async () => {
    const onNameChange = vi.fn().mockResolvedValue(undefined);
    render(<AgentInfoCard agent={agent} onNameChange={onNameChange} />);

    fireEvent.click(screen.getByText('web-server-01'));
    const input = screen.getByDisplayValue('web-server-01');
    fireEvent.change(input, { target: { value: 'Servidor Producción' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await waitFor(() => {
      expect(onNameChange).toHaveBeenCalledWith('Servidor Producción');
    });
  });

  it('should cancel editing on Escape without calling onNameChange', () => {
    const onNameChange = vi.fn();
    render(<AgentInfoCard agent={agent} onNameChange={onNameChange} />);

    fireEvent.click(screen.getByText('web-server-01'));
    const input = screen.getByDisplayValue('web-server-01');
    fireEvent.change(input, { target: { value: 'Changed' } });
    fireEvent.keyDown(input, { key: 'Escape' });

    expect(onNameChange).not.toHaveBeenCalled();
    expect(screen.getByText('web-server-01')).toBeDefined();
  });

  it('should not call onNameChange if name is empty', () => {
    const onNameChange = vi.fn();
    render(<AgentInfoCard agent={agent} onNameChange={onNameChange} />);

    fireEvent.click(screen.getByText('web-server-01'));
    const input = screen.getByDisplayValue('web-server-01');
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(onNameChange).not.toHaveBeenCalled();
  });

  it('should save on blur', async () => {
    const onNameChange = vi.fn().mockResolvedValue(undefined);
    render(<AgentInfoCard agent={agent} onNameChange={onNameChange} />);

    fireEvent.click(screen.getByText('web-server-01'));
    const input = screen.getByDisplayValue('web-server-01');
    fireEvent.change(input, { target: { value: 'Nuevo nombre' } });
    fireEvent.blur(input);

    await waitFor(() => {
      expect(onNameChange).toHaveBeenCalledWith('Nuevo nombre');
    });
  });
});
