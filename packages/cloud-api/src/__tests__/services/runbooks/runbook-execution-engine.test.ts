import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createRunbookExecutionEngine } from '../../../services/runbooks/runbook-execution-engine.js';
import type {
  RunbookRow,
  RunbookExecutionRow,
} from '../../../repositories/runbook-repository.js';

const TENANT_ID = 'tenant-001';
const RUNBOOK_ID = 'runbook-001';
const EXEC_ID = 'exec-001';
const AGENT_ID = 'agent-001';

function baseRunbook(steps: RunbookRow['steps']): RunbookRow {
  return {
    id: RUNBOOK_ID,
    tenant_id: TENANT_ID,
    name: 'Runbook',
    description: 'Test',
    steps,
    enabled: true,
    created_at: '2026-02-15T00:00:00Z',
    updated_at: '2026-02-15T00:00:00Z',
  };
}

function baseExecution(): RunbookExecutionRow {
  return {
    id: EXEC_ID,
    runbook_id: RUNBOOK_ID,
    agent_id: AGENT_ID,
    tenant_id: TENANT_ID,
    trigger: 'manual',
    trigger_id: null,
    status: 'running',
    current_step: 0,
    step_results: [],
    started_at: '2026-02-15T00:00:00Z',
    completed_at: null,
  };
}

describe('HIST-053 runbook execution engine', () => {
  let execution: RunbookExecutionRow;
  let runbook: RunbookRow;
  let updateExecution: ReturnType<typeof vi.fn>;
  let getExecution: ReturnType<typeof vi.fn>;
  let getRunbook: ReturnType<typeof vi.fn>;
  let commandExecutor: ReturnType<typeof vi.fn>;
  let sleep: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    execution = baseExecution();
    runbook = baseRunbook([]);
    updateExecution = vi.fn(async (_tenantId, _execId, updates) => {
      execution = { ...execution, ...updates };
      return execution;
    });
    getExecution = vi.fn(async () => execution);
    getRunbook = vi.fn(async () => runbook);
    commandExecutor = vi.fn();
    sleep = vi.fn(async () => {});
  });

  it('should execute steps in order and record step_results', async () => {
    const prompts: string[] = [];
    commandExecutor = vi.fn(async ({ prompt }) => {
      prompts.push(prompt);
      return { command_id: `cmd-${prompts.length}`, output: 'ok', exit_code: 0 };
    });

    runbook = baseRunbook([
      {
        order: 1,
        name: 'Step 1',
        prompt: 'echo one',
        on_failure: 'stop',
        max_retries: 3,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
      {
        order: 2,
        name: 'Step 2',
        prompt: 'echo two',
        on_failure: 'stop',
        max_retries: 3,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
    ]);

    const engine = createRunbookExecutionEngine({
      store: { getExecution, updateExecution, getRunbook },
      commandExecutor,
      sleep,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    await engine.runExecution({ tenantId: TENANT_ID, executionId: EXEC_ID, runbook });

    expect(prompts).toEqual(['echo one', 'echo two']);
    expect(execution.status).toBe('completed');
    expect(execution.step_results).toHaveLength(2);
    expect(execution.step_results[0].status).toBe('success');
    expect(execution.step_results[0].output).toBe('ok');
    expect(execution.step_results[0].started_at).toBeTruthy();
    expect(execution.step_results[0].completed_at).toBeTruthy();
  });

  it('should retry with backoff and handle skip/stop failures', async () => {
    const outputs = [
      { output: 'fail-skip', exit_code: 1 },
      { output: 'fail-retry', exit_code: 1 },
      { output: 'fail-retry', exit_code: 1 },
      { output: 'ok-retry', exit_code: 0 },
      { output: 'fail-stop', exit_code: 1 },
    ];
    commandExecutor = vi.fn(async () => {
      const next = outputs.shift();
      if (!next) throw new Error('missing output');
      return { command_id: `cmd-${outputs.length}`, ...next };
    });

    runbook = baseRunbook([
      {
        order: 1,
        name: 'Skip step',
        prompt: 'skip',
        on_failure: 'skip',
        max_retries: 0,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
      {
        order: 2,
        name: 'Retry step',
        prompt: 'retry',
        on_failure: 'retry',
        max_retries: 2,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
      {
        order: 3,
        name: 'Stop step',
        prompt: 'stop',
        on_failure: 'stop',
        max_retries: 0,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
      {
        order: 4,
        name: 'Never runs',
        prompt: 'never',
        on_failure: 'stop',
        max_retries: 0,
        timeout_seconds: 300,
        requires_approval: false,
        condition: { type: 'always' },
      },
    ]);

    const engine = createRunbookExecutionEngine({
      store: { getExecution, updateExecution, getRunbook },
      commandExecutor,
      sleep,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    await engine.runExecution({ tenantId: TENANT_ID, executionId: EXEC_ID, runbook });

    expect(sleep).toHaveBeenCalledTimes(2);
    expect(execution.status).toBe('failed');
    expect(execution.step_results[0].status).toBe('failure');
    expect(execution.step_results[1].status).toBe('success');
    expect(execution.step_results[2].status).toBe('failure');
    expect(execution.step_results.find((r) => r.step_order === 4)).toBeUndefined();
  });

  it('should pause and create approval request when required', async () => {
    const createApprovalRequest = vi.fn(async () => ({ id: 'approval-1' }));
    runbook = baseRunbook([
      {
        order: 1,
        name: 'Approval',
        prompt: 'do risky thing',
        on_failure: 'stop',
        max_retries: 0,
        timeout_seconds: 300,
        requires_approval: true,
        condition: { type: 'always' },
      },
    ]);

    const engine = createRunbookExecutionEngine({
      store: { getExecution, updateExecution, getRunbook, createApprovalRequest },
      commandExecutor,
      sleep,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    await engine.runExecution({ tenantId: TENANT_ID, executionId: EXEC_ID, runbook });

    expect(createApprovalRequest).toHaveBeenCalled();
    expect(execution.status).toBe('paused');
    expect(execution.step_results[0].status).toBe('waiting_approval');
  });

  it('should resume on approval and cancel on rejection', async () => {
    runbook = baseRunbook([
      {
        order: 1,
        name: 'Approval',
        prompt: 'approved step',
        on_failure: 'stop',
        max_retries: 0,
        timeout_seconds: 300,
        requires_approval: true,
        condition: { type: 'always' },
      },
    ]);

    execution = {
      ...execution,
      status: 'paused',
      step_results: [
        {
          step_order: 1,
          status: 'waiting_approval',
        },
      ],
    };

    commandExecutor = vi.fn(async () => ({ command_id: 'cmd-1', output: 'ok', exit_code: 0 }));

    const engine = createRunbookExecutionEngine({
      store: { getExecution, updateExecution, getRunbook },
      commandExecutor,
      sleep,
      logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    });

    await engine.resumeExecution({ tenantId: TENANT_ID, executionId: EXEC_ID, decision: 'approved' });

    expect(execution.status).toBe('completed');

    execution = {
      ...execution,
      status: 'paused',
      step_results: [
        {
          step_order: 1,
          status: 'waiting_approval',
        },
      ],
    };

    await engine.resumeExecution({ tenantId: TENANT_ID, executionId: EXEC_ID, decision: 'rejected' });

    expect(execution.status).toBe('cancelled');
  });
});
