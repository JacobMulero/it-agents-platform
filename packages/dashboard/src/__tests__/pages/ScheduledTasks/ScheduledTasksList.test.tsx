import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScheduledTasksList } from '../../../pages/ScheduledTasks/ScheduledTasksList.js';
import type { ScheduledTask } from '@it-agents/shared';

afterEach(cleanup);

const baseMock: ScheduledTask = {
  id: 't1',
  name: 'Disk Cleanup',
  prompt: 'Clean temp files',
  prompt_version: 1,
  schedule: { type: 'cron', value: '0 2 * * *' },
  timeout_seconds: 300,
  mode: 'maintenance',
  model: 'standard',
  retry_policy: { max_retries: 3, backoff_base: 2, backoff_cap: 60 },
  enabled: true,
  last_run_at: '2026-02-19T02:00:00Z',
  last_status: 'success',
  next_run_at: '2026-02-20T02:00:00Z',
  total_runs: 10,
  consecutive_failures: 0,
};

interface TaskWithAgent extends ScheduledTask {
  agent_id: string;
  agent_name: string;
}

const mockTasks: TaskWithAgent[] = [
  { ...baseMock, agent_id: 'a1', agent_name: 'Server-01' },
  {
    ...baseMock,
    id: 't2',
    name: 'Log Rotation',
    schedule: { type: 'every', value: '6h' },
    enabled: false,
    last_status: 'failure',
    agent_id: 'a2',
    agent_name: 'Server-02',
  },
  {
    ...baseMock,
    id: 't3',
    name: 'Health Check',
    schedule: { type: 'cron', value: '*/15 * * * *' },
    enabled: true,
    last_status: null,
    agent_id: 'a1',
    agent_name: 'Server-01',
  },
];

describe('ScheduledTasksList', () => {
  it('should render a table with task rows', () => {
    render(
      <MemoryRouter>
        <ScheduledTasksList tasks={mockTasks} onCreateClick={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Disk Cleanup')).toBeDefined();
    expect(screen.getByText('Log Rotation')).toBeDefined();
    expect(screen.getByText('Health Check')).toBeDefined();
    expect(screen.getAllByText('Server-01').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('Server-02')).toBeDefined();
  });

  it('should show empty state with CTA when no tasks', () => {
    const onCreate = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTasksList tasks={[]} onCreateClick={onCreate} />
      </MemoryRouter>,
    );
    const cta = screen.getByRole('button', { name: /crear tarea/i });
    expect(cta).toBeDefined();
    fireEvent.click(cta);
    expect(onCreate).toHaveBeenCalledOnce();
  });

  it('should filter tasks by status', () => {
    render(
      <MemoryRouter>
        <ScheduledTasksList tasks={mockTasks} onCreateClick={vi.fn()} />
      </MemoryRouter>,
    );
    // Click "Paused" filter
    const pausedFilter = screen.getByRole('button', { name: /pausada/i });
    fireEvent.click(pausedFilter);
    // Only disabled task should be visible
    expect(screen.getByText('Log Rotation')).toBeDefined();
    expect(screen.queryByText('Disk Cleanup')).toBeNull();
    expect(screen.queryByText('Health Check')).toBeNull();
  });
});
