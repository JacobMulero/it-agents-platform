import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ScheduledTasksPage } from '../../../pages/ScheduledTasks/index.js';

afterEach(cleanup);

vi.mock('../../../hooks/useApiClient.js', () => ({
  useApiClient: () => ({
    get: vi.fn().mockResolvedValue({ data: [] }),
    post: vi.fn().mockResolvedValue({}),
    put: vi.fn().mockResolvedValue({}),
  }),
}));

vi.mock('../../../hooks/useScheduledTasks.js', () => ({
  useScheduledTasks: () => ({
    tasks: [
      {
        id: 't1',
        name: 'Disk Cleanup',
        prompt: 'Clean temp',
        prompt_version: 1,
        schedule: { type: 'cron', value: '0 2 * * *' },
        timeout_seconds: 300,
        mode: 'maintenance',
        model: 'standard',
        retry_policy: { max_retries: 3, backoff_base: 2, backoff_cap: 60 },
        enabled: true,
        last_run_at: '2026-02-19T02:00:00Z',
        last_status: 'success',
        next_run_at: null,
        total_runs: 5,
        consecutive_failures: 0,
        agent_id: 'a1',
        agent_name: 'Server-01',
      },
    ],
    loading: false,
    error: null,
    refetch: vi.fn(),
  }),
}));

describe('ScheduledTasksPage', () => {
  it('should render the page title and task list', () => {
    render(
      <MemoryRouter>
        <ScheduledTasksPage />
      </MemoryRouter>,
    );
    expect(screen.getByText('Tareas programadas')).toBeDefined();
    expect(screen.getByText('Disk Cleanup')).toBeDefined();
  });
});
