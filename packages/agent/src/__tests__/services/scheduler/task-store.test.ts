import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTaskStore } from '../../../services/scheduler/task-store.js';
import type { ScheduledTask, TaskScheduleFile } from '@it-agents/shared';

function createTestTask(overrides: Partial<ScheduledTask> = {}): ScheduledTask {
  return {
    id: 'task-001',
    name: 'Test disk check',
    prompt: 'Check disk usage and report',
    prompt_version: 1,
    schedule: { type: 'every', value: '5 minutes' },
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

function createMockFs() {
  const files = new Map<string, string>();
  return {
    files,
    readFile: vi.fn(async (path: string) => {
      const content = files.get(path);
      if (content === undefined) {
        const err = new Error(`ENOENT: no such file or directory, open '${path}'`) as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        throw err;
      }
      return content;
    }),
    writeFile: vi.fn(async (path: string, data: string) => {
      files.set(path, data);
    }),
    mkdir: vi.fn(async () => {}),
    rename: vi.fn(async (oldPath: string, newPath: string) => {
      const content = files.get(oldPath);
      if (content !== undefined) {
        files.set(newPath, content);
        files.delete(oldPath);
      }
    }),
  };
}

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

describe('TaskStore', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should save and load tasks with prompt, mode, model, and prompt_version', async () => {
    const mockFs = createMockFs();
    const store = createTaskStore({ dataDir: '/tmp/test', fs: mockFs, logger });

    const task = createTestTask({ mode: 'action', model: 'deep', prompt_version: 3 });
    await store.save({ version: 2, synced_at: null, tasks: [task] });
    const loaded = await store.load();

    expect(loaded.version).toBe(2);
    expect(loaded.tasks).toHaveLength(1);
    expect(loaded.tasks[0].prompt).toBe('Check disk usage and report');
    expect(loaded.tasks[0].mode).toBe('action');
    expect(loaded.tasks[0].model).toBe('deep');
    expect(loaded.tasks[0].prompt_version).toBe(3);
  });

  it('should return empty schedule when file does not exist', async () => {
    const mockFs = createMockFs();
    const store = createTaskStore({ dataDir: '/tmp/test', fs: mockFs, logger });

    const loaded = await store.load();

    expect(loaded).toEqual({ version: 2, synced_at: null, tasks: [] });
  });

  it('should update task in-memory via updateTask', async () => {
    const mockFs = createMockFs();
    const store = createTaskStore({ dataDir: '/tmp/test', fs: mockFs, logger });

    const task = createTestTask();
    await store.save({ version: 2, synced_at: null, tasks: [task] });
    await store.load();

    store.updateTask('task-001', { last_run_at: '2026-02-15T10:00:00Z', total_runs: 1 });

    const updated = store.getTask('task-001');
    expect(updated?.last_run_at).toBe('2026-02-15T10:00:00Z');
    expect(updated?.total_runs).toBe(1);
  });

  it('should use write-rename pattern for atomic saves', async () => {
    const mockFs = createMockFs();
    const store = createTaskStore({ dataDir: '/tmp/test', fs: mockFs, logger });

    await store.save({ version: 2, synced_at: null, tasks: [createTestTask()] });

    expect(mockFs.writeFile).toHaveBeenCalledWith(
      '/tmp/test/tasks.json.tmp',
      expect.any(String),
    );
    expect(mockFs.rename).toHaveBeenCalledWith(
      '/tmp/test/tasks.json.tmp',
      '/tmp/test/tasks.json',
    );
  });
});
