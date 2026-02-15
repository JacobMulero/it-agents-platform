import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createScheduleSync } from '../../../services/scheduler/schedule-sync.js';
import type { ScheduledTask, TaskScheduleFile } from '@it-agents/shared';

function createTestTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'task-001',
    name: 'Test disk check',
    prompt: 'Check disk usage',
    prompt_version: 1,
    schedule: { type: 'every', value: '5 minutes' },
    timeout_seconds: 60,
    mode: 'analysis',
    model: 'fast',
    retry_policy: { max_retries: 3, backoff_base: 60, backoff_cap: 3600 },
    enabled: true,
    last_run_at: '2026-02-15T09:00:00Z',
    last_status: 'success',
    next_run_at: '2026-02-15T09:05:00Z',
    total_runs: 10,
    consecutive_failures: 0,
    ...overrides,
  };
}

function createDeps() {
  return {
    sendSync: vi.fn(async () => ({ authoritative_tasks: [] as ScheduledTask[], synced_at: '2026-02-15T10:00:00Z' })),
    store: {
      load: vi.fn(async () => ({ version: 2 as const, synced_at: null, tasks: [] as ScheduledTask[] })),
      save: vi.fn(async () => {}),
      getTask: vi.fn(() => undefined as ScheduledTask | undefined),
      updateTask: vi.fn(),
      getTasks: vi.fn(() => [] as ScheduledTask[]),
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('ScheduleSync', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should add new tasks from cloud to local store', async () => {
    const deps = createDeps();
    const cloudTask = createTestTask({ id: 'new-task', name: 'Cloud task' });
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [cloudTask],
      synced_at: '2026-02-15T10:00:00Z',
    });
    deps.store.getTasks.mockReturnValue([]);

    const sync = createScheduleSync(deps);
    const result = await sync.sync();

    expect(deps.store.save).toHaveBeenCalledWith(
      expect.objectContaining({
        tasks: expect.arrayContaining([
          expect.objectContaining({ id: 'new-task', name: 'Cloud task' }),
        ]),
      }),
    );
    expect(result.added).toBe(1);
  });

  it('should remove tasks that cloud no longer has', async () => {
    const deps = createDeps();
    const localTask = createTestTask({ id: 'old-task' });
    deps.store.getTasks.mockReturnValue([localTask]);
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [],
      synced_at: '2026-02-15T10:00:00Z',
    });

    const sync = createScheduleSync(deps);
    const result = await sync.sync();

    expect(deps.store.save).toHaveBeenCalledWith(
      expect.objectContaining({ tasks: [] }),
    );
    expect(result.removed).toBe(1);
  });

  it('should update task schedule while preserving local stats', async () => {
    const deps = createDeps();
    const localTask = createTestTask({
      id: 'task-001',
      schedule: { type: 'every', value: '5 minutes' },
      last_run_at: '2026-02-15T09:55:00Z',
      total_runs: 42,
    });
    const cloudTask = createTestTask({
      id: 'task-001',
      schedule: { type: 'every', value: '10 minutes' },
      last_run_at: null, // Cloud doesn't have local stats
      total_runs: 0,
    });

    deps.store.getTasks.mockReturnValue([localTask]);
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [cloudTask],
      synced_at: '2026-02-15T10:00:00Z',
    });

    const sync = createScheduleSync(deps);
    await sync.sync();

    const savedFile = deps.store.save.mock.calls[0][0] as TaskScheduleFile;
    const merged = savedFile.tasks[0];
    expect(merged.schedule).toEqual({ type: 'every', value: '10 minutes' });
    expect(merged.last_run_at).toBe('2026-02-15T09:55:00Z');
    expect(merged.total_runs).toBe(42);
  });

  it('should detect prompt_version changes and log them', async () => {
    const deps = createDeps();
    const localTask = createTestTask({ id: 'task-001', prompt: 'old prompt', prompt_version: 1 });
    const cloudTask = createTestTask({ id: 'task-001', prompt: 'new improved prompt', prompt_version: 2 });

    deps.store.getTasks.mockReturnValue([localTask]);
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [cloudTask],
      synced_at: '2026-02-15T10:00:00Z',
    });

    const sync = createScheduleSync(deps);
    await sync.sync();

    expect(deps.logger.info).toHaveBeenCalledWith(
      expect.stringContaining('prompt actualizado v1 -> v2'),
    );
  });

  it('should update mode changes from cloud', async () => {
    const deps = createDeps();
    const localTask = createTestTask({ id: 'task-001', mode: 'analysis' });
    const cloudTask = createTestTask({ id: 'task-001', mode: 'action' });

    deps.store.getTasks.mockReturnValue([localTask]);
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [cloudTask],
      synced_at: '2026-02-15T10:00:00Z',
    });

    const sync = createScheduleSync(deps);
    await sync.sync();

    const savedFile = deps.store.save.mock.calls[0][0] as TaskScheduleFile;
    expect(savedFile.tasks[0].mode).toBe('action');
  });

  it('should update model changes from cloud', async () => {
    const deps = createDeps();
    const localTask = createTestTask({ id: 'task-001', model: 'fast' });
    const cloudTask = createTestTask({ id: 'task-001', model: 'deep' });

    deps.store.getTasks.mockReturnValue([localTask]);
    deps.sendSync.mockResolvedValue({
      authoritative_tasks: [cloudTask],
      synced_at: '2026-02-15T10:00:00Z',
    });

    const sync = createScheduleSync(deps);
    await sync.sync();

    const savedFile = deps.store.save.mock.calls[0][0] as TaskScheduleFile;
    expect(savedFile.tasks[0].model).toBe('deep');
  });
});
