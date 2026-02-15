import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTaskScheduler } from '../../../services/scheduler/task-scheduler.js';
import type { ScheduledTask } from '@it-agents/shared';

function createTestTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'task-001',
    name: 'Test disk check',
    prompt: 'Check disk usage',
    prompt_version: 1,
    schedule: { type: 'every', value: '30 seconds' },
    timeout_seconds: 60,
    mode: 'analysis',
    model: 'fast',
    retry_policy: { max_retries: 3, backoff_base: 60, backoff_cap: 3600 },
    enabled: true,
    last_run_at: null,
    last_status: null,
    next_run_at: null,
    total_runs: 0,
    consecutive_failures: 0,
    ...overrides,
  };
}

function createDeps() {
  return {
    store: {
      load: vi.fn(async () => ({ version: 2 as const, synced_at: null, tasks: [] as ScheduledTask[] })),
      save: vi.fn(async () => {}),
      getTask: vi.fn(() => undefined as ScheduledTask | undefined),
      updateTask: vi.fn(),
      getTasks: vi.fn(() => [] as ScheduledTask[]),
    },
    runner: {
      run: vi.fn(async () => ({
        task_id: 'task-001',
        status: 'success' as const,
        mode: 'analysis',
        model: 'fast',
        prompt_version: 1,
        duration_ms: 100,
        result: { summary: 'OK', findings: [], actions_taken: [], recommendations: [] },
      })),
    },
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('TaskScheduler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('should start and register interval tasks from store', async () => {
    const deps = createDeps();
    const tasks = [createTestTask(), createTestTask({ id: 'task-002', name: 'Second task' })];
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks });
    deps.store.getTasks.mockReturnValue(tasks);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();

    // Advance past one interval (30 seconds)
    await vi.advanceTimersByTimeAsync(31_000);

    expect(deps.runner.run).toHaveBeenCalledTimes(2);
    scheduler.stop();
  });

  it('should stop and cancel all timers cleanly', async () => {
    const deps = createDeps();
    const tasks = [createTestTask()];
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks });
    deps.store.getTasks.mockReturnValue(tasks);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();
    scheduler.stop();

    // Advance time - should NOT trigger any runs
    await vi.advanceTimersByTimeAsync(60_000);

    expect(deps.runner.run).not.toHaveBeenCalled();
  });

  it('should not execute a disabled/paused task', async () => {
    const deps = createDeps();
    const tasks = [createTestTask({ enabled: false })];
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks });
    deps.store.getTasks.mockReturnValue(tasks);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();

    await vi.advanceTimersByTimeAsync(31_000);

    expect(deps.runner.run).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it('should pause and resume a specific task', async () => {
    const deps = createDeps();
    const task = createTestTask();
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks: [task] });
    deps.store.getTasks.mockReturnValue([task]);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();

    // Pause task
    scheduler.pauseTask('task-001');

    await vi.advanceTimersByTimeAsync(31_000);
    expect(deps.runner.run).not.toHaveBeenCalled();

    // Resume task
    scheduler.resumeTask('task-001');

    await vi.advanceTimersByTimeAsync(31_000);
    expect(deps.runner.run).toHaveBeenCalledTimes(1);

    scheduler.stop();
  });

  it('should handle "at" schedule for one-time execution', async () => {
    const deps = createDeps();
    const futureDate = new Date(Date.now() + 10_000).toISOString();
    const tasks = [createTestTask({ schedule: { type: 'at', value: futureDate } })];
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks });
    deps.store.getTasks.mockReturnValue(tasks);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();

    await vi.advanceTimersByTimeAsync(11_000);

    expect(deps.runner.run).toHaveBeenCalledTimes(1);
    scheduler.stop();
  });

  it('should skip "at" schedule if date already passed', async () => {
    const deps = createDeps();
    const pastDate = new Date(Date.now() - 60_000).toISOString();
    const tasks = [createTestTask({ schedule: { type: 'at', value: pastDate } })];
    deps.store.load.mockResolvedValue({ version: 2, synced_at: null, tasks });
    deps.store.getTasks.mockReturnValue(tasks);

    const scheduler = createTaskScheduler(deps);
    await scheduler.start();

    await vi.advanceTimersByTimeAsync(1_000);

    expect(deps.runner.run).not.toHaveBeenCalled();
    expect(deps.logger.info).toHaveBeenCalledWith(
      expect.stringContaining('already passed'),
    );
    scheduler.stop();
  });
});
