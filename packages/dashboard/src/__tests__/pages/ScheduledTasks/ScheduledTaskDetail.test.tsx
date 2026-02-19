import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScheduledTaskDetail } from '../../../pages/ScheduledTasks/ScheduledTaskDetail.js';
import type { ScheduledTask } from '@it-agents/shared';

afterEach(cleanup);

const mockTask: ScheduledTask & { agent_id: string; agent_name: string } = {
  id: 't1',
  name: 'Disk Cleanup',
  prompt: 'Clean temp files older than 7 days',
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
  agent_id: 'a1',
  agent_name: 'Server-01',
};

const mockExecutions = [
  { id: 'e1', started_at: '2026-02-19T02:00:00Z', finished_at: '2026-02-19T02:01:30Z', status: 'success' as const, duration_ms: 90000 },
  { id: 'e2', started_at: '2026-02-18T02:00:00Z', finished_at: '2026-02-18T02:02:00Z', status: 'failure' as const, duration_ms: 120000 },
];

describe('ScheduledTaskDetail', () => {
  it('should render task info', () => {
    render(
      <MemoryRouter>
        <ScheduledTaskDetail task={mockTask} executions={mockExecutions} onPause={vi.fn()} onResume={vi.fn()} onDelete={vi.fn()} onBack={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByText('Disk Cleanup')).toBeDefined();
    expect(screen.getByText('Server-01')).toBeDefined();
    expect(screen.getByText(/0 2 \* \* \*/)).toBeDefined();
  });

  it('should render execution history', () => {
    render(
      <MemoryRouter>
        <ScheduledTaskDetail task={mockTask} executions={mockExecutions} onPause={vi.fn()} onResume={vi.fn()} onDelete={vi.fn()} onBack={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getAllByText(/success/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/failure/i).length).toBeGreaterThanOrEqual(1);
  });

  it('should show Pause button for enabled task and call onPause', () => {
    const onPause = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTaskDetail task={mockTask} executions={[]} onPause={onPause} onResume={vi.fn()} onDelete={vi.fn()} onBack={vi.fn()} />
      </MemoryRouter>,
    );
    const btn = screen.getByRole('button', { name: /pause/i });
    fireEvent.click(btn);
    expect(onPause).toHaveBeenCalledOnce();
  });

  it('should show Resume button for disabled task', () => {
    const onResume = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTaskDetail task={{ ...mockTask, enabled: false }} executions={[]} onPause={vi.fn()} onResume={onResume} onDelete={vi.fn()} onBack={vi.fn()} />
      </MemoryRouter>,
    );
    const btn = screen.getByRole('button', { name: /resume/i });
    fireEvent.click(btn);
    expect(onResume).toHaveBeenCalledOnce();
  });

  it('should show delete confirmation on click', () => {
    const onDelete = vi.fn();
    render(
      <MemoryRouter>
        <ScheduledTaskDetail task={mockTask} executions={[]} onPause={vi.fn()} onResume={vi.fn()} onDelete={onDelete} onBack={vi.fn()} />
      </MemoryRouter>,
    );
    const btn = screen.getByRole('button', { name: /delete/i });
    fireEvent.click(btn);
    // Should show confirm button
    const confirmBtn = screen.getByRole('button', { name: /confirm/i });
    fireEvent.click(confirmBtn);
    expect(onDelete).toHaveBeenCalledOnce();
  });
});
