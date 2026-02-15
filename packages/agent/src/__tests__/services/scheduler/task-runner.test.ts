import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createTaskRunner } from '../../../services/scheduler/task-runner.js';
import type { ScheduledTask } from '@it-agents/shared';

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
    last_run_at: null,
    last_status: null,
    next_run_at: null,
    total_runs: 0,
    consecutive_failures: 0,
    ...overrides,
  };
}

function createDeps(overrides: Partial<ReturnType<typeof defaultDeps>> = {}) {
  return { ...defaultDeps(), ...overrides };
}

function defaultDeps() {
  return {
    executePrompt: vi.fn(async () => JSON.stringify({
      summary: 'All good',
      findings: [],
      actions_taken: [],
      recommendations: [],
    })),
    reportResult: vi.fn(async () => {}),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('TaskRunner', () => {
  beforeEach(() => vi.clearAllMocks());

  it('should execute task and report structured result to cloud', async () => {
    const deps = createDeps();
    const runner = createTaskRunner(deps);
    const task = createTestTask();

    const result = await runner.run(task);

    expect(result.status).toBe('success');
    expect(result.result.summary).toBe('All good');
    expect(deps.executePrompt).toHaveBeenCalledWith(
      expect.objectContaining({ fullPrompt: expect.stringContaining('Check disk usage') }),
      60,
    );
    expect(deps.reportResult).toHaveBeenCalledWith(
      expect.objectContaining({
        task_id: 'task-001',
        status: 'success',
        mode: 'analysis',
        model: 'fast',
        prompt_version: 1,
      }),
    );
  });

  it('should return failure when executePrompt throws', async () => {
    const deps = createDeps({
      executePrompt: vi.fn(async () => { throw new Error('OpenCode timeout'); }),
    });
    const runner = createTaskRunner(deps);
    const task = createTestTask({ retry_policy: { max_retries: 0, backoff_base: 60, backoff_cap: 3600 } });

    const result = await runner.run(task);

    expect(result.status).toBe('failure');
    expect(result.error).toBe('OpenCode timeout');
    expect(deps.reportResult).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failure' }),
    );
  });

  it('should skip execution if task is already running', async () => {
    const deps = createDeps({
      executePrompt: vi.fn(() => new Promise((resolve) => setTimeout(() => resolve('{}'), 100))),
    });
    const runner = createTaskRunner(deps);
    const task = createTestTask();

    // Start first run (don't await)
    const run1 = runner.run(task);
    // Try second run immediately
    const run2 = await runner.run(task);

    expect(run2.status).toBe('skipped');
    expect(deps.logger.warn).toHaveBeenCalledWith(
      expect.stringContaining('already running'),
    );

    await run1; // cleanup
  });

  it('should include duration_ms in result', async () => {
    const deps = createDeps();
    const runner = createTaskRunner(deps);
    const task = createTestTask();

    const result = await runner.run(task);

    expect(result.duration_ms).toBeGreaterThanOrEqual(0);
  });
});
