import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { AgentSelector } from '../../../components/commands/AgentSelector.js';
import type { AgentInfo } from '@it-agents/shared';

afterEach(cleanup);

const agents: AgentInfo[] = [
  { id: '1', tenant_id: 't1', name: 'web-server-01', fingerprint: 'fp1', status: 'online', version: '1.0', os: 'Linux', hostname: 'web1', last_heartbeat_at: null, registered_at: '2026-01-01' },
  { id: '2', tenant_id: 't1', name: 'db-server-01', fingerprint: 'fp2', status: 'offline', version: '1.0', os: 'Linux', hostname: 'db1', last_heartbeat_at: null, registered_at: '2026-01-01' },
];

describe('AgentSelector', () => {
  it('should render agent options and filter by search', () => {
    render(<AgentSelector agents={agents} selected={[]} onChange={() => {}} />);
    const input = screen.getByPlaceholderText(/search/i);
    fireEvent.change(input, { target: { value: 'web' } });
    expect(screen.getByText('web-server-01')).toBeDefined();
    expect(screen.queryByText('db-server-01')).toBeNull();
  });

  it('should add selected agent as chip and remove on click', () => {
    const onChange = vi.fn();
    render(<AgentSelector agents={agents} selected={['1']} onChange={onChange} />);
    expect(screen.getByText('web-server-01')).toBeDefined();
    // Click remove button (×)
    const removeBtn = screen.getByLabelText('Remove web-server-01');
    fireEvent.click(removeBtn);
    expect(onChange).toHaveBeenCalledWith([]);
  });
});
