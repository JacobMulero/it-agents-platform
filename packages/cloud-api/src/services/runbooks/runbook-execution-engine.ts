import type pg from 'pg';
import type {
  RunbookStep,
  StepResult,
  RunbookExecutionStatus,
} from '@it-agents/shared';
import { evaluateSuccessCondition, evaluateStepCondition } from './condition-evaluator.js';
import { enqueueCommand } from '../command-queue-service.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { findCommandById } from '../../repositories/command-repository.js';
import type {
  RunbookRow,
  RunbookExecutionRow,
} from '../../repositories/runbook-repository.js';

export interface RunbookExecutionStore {
  getExecution: (tenantId: string, executionId: string) => Promise<RunbookExecutionRow | null>;
  updateExecution: (
    tenantId: string,
    executionId: string,
    updates: Partial<Pick<RunbookExecutionRow, 'status' | 'current_step' | 'step_results' | 'completed_at'>>,
  ) => Promise<RunbookExecutionRow | null>;
  getRunbook?: (tenantId: string, runbookId: string) => Promise<RunbookRow | null>;
  createApprovalRequest?: (
    tenantId: string,
    input: { agent_id: string; action: string; context: Record<string, unknown> },
  ) => Promise<{ id: string }>;
}

export interface CommandExecutionResult {
  command_id: string;
  output: string | null;
  exit_code: number | null;
  status: 'success' | 'failure' | 'timeout';
}

export type CommandExecutor = (input: {
  tenantId: string;
  agentId: string;
  prompt: string;
  timeoutSeconds: number;
}) => Promise<CommandExecutionResult>;

export interface ApprovalResult {
  status: 'approved' | 'rejected' | 'pending';
  requestId?: string;
}

export type ApprovalProvider = (input: {
  tenantId: string;
  agentId: string;
  runbookId: string;
  executionId: string;
  stepOrder: number;
  stepName: string;
  prompt: string;
}) => Promise<ApprovalResult>;

export interface RunbookExecutionEngineDeps {
  store: RunbookExecutionStore;
  commandExecutor: CommandExecutor;
  approvalProvider?: ApprovalProvider;
  sleep?: (ms: number) => Promise<void>;
  logger: { info: Function; warn: Function; error: Function };
}

const DEFAULT_SLEEP = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function normalizeSteps(steps: RunbookStep[]): RunbookStep[] {
  return [...steps].sort((a, b) => a.order - b.order);
}

function upsertStepResult(results: StepResult[], next: StepResult): StepResult[] {
  const idx = results.findIndex((r) => r.step_order === next.step_order);
  const updated = [...results];
  if (idx >= 0) {
    updated[idx] = { ...updated[idx], ...next };
  } else {
    updated.push(next);
  }
  return updated;
}

function shouldCompleteStatus(status: RunbookExecutionStatus): boolean {
  return ['completed', 'failed', 'cancelled'].includes(status);
}

export function createRunbookExecutionEngine(deps: RunbookExecutionEngineDeps) {
  const sleep = deps.sleep ?? DEFAULT_SLEEP;
  const approvalProvider = deps.approvalProvider ?? (async (input) => {
    if (!deps.store.createApprovalRequest) {
      return { status: 'pending' as const };
    }
    const request = await deps.store.createApprovalRequest(input.tenantId, {
      agent_id: input.agentId,
      action: `runbook_step:${input.runbookId}:${input.stepOrder}`,
      context: {
        runbook_id: input.runbookId,
        execution_id: input.executionId,
        step_order: input.stepOrder,
        step_name: input.stepName,
      },
    });
    return { status: 'pending', requestId: request.id };
  });

  async function runExecution({
    tenantId,
    executionId,
    runbook,
    resume = false,
  }: {
    tenantId: string;
    executionId: string;
    runbook: RunbookRow;
    resume?: boolean;
  }): Promise<void> {
    const execution = await deps.store.getExecution(tenantId, executionId);
    if (!execution) return;

    let stepResults: StepResult[] = Array.isArray(execution.step_results) ? execution.step_results : [];
    const steps = normalizeSteps(runbook.steps);
    let currentIndex = Math.max(execution.current_step ?? 0, 0);

    if (currentIndex >= steps.length) {
      if (!shouldCompleteStatus(execution.status)) {
        await deps.store.updateExecution(tenantId, executionId, { status: 'completed', completed_at: new Date().toISOString() });
      }
      return;
    }

    for (let i = currentIndex; i < steps.length; i++) {
      const step = steps[i];
      const previousStep = i > 0
        ? stepResults.find((r) => r.step_order === steps[i - 1].order)
        : null;

      const shouldRun = evaluateStepCondition(step.condition, previousStep);
      if (!shouldRun) {
        stepResults = upsertStepResult(stepResults, {
          step_order: step.order,
          status: 'skipped',
          started_at: new Date().toISOString(),
          completed_at: new Date().toISOString(),
        });
        await deps.store.updateExecution(tenantId, executionId, {
          step_results: stepResults,
          current_step: i + 1,
        });
        continue;
      }

      const existingResult = stepResults.find((r) => r.step_order === step.order);
      const approvalGranted = resume && existingResult?.status === 'waiting_approval';
      if (step.requires_approval && !approvalGranted) {
        const approval = await approvalProvider({
          tenantId,
          agentId: execution.agent_id,
          runbookId: runbook.id,
          executionId,
          stepOrder: step.order,
          stepName: step.name,
          prompt: step.prompt,
        });

        if (approval.status === 'approved') {
          // continue to execution
        } else if (approval.status === 'rejected') {
          stepResults = upsertStepResult(stepResults, {
            step_order: step.order,
            status: 'failure',
            error: 'approval_rejected',
            completed_at: new Date().toISOString(),
          });
          await deps.store.updateExecution(tenantId, executionId, {
            status: 'cancelled',
            step_results: stepResults,
            current_step: i,
            completed_at: new Date().toISOString(),
          });
          return;
        } else {
          stepResults = upsertStepResult(stepResults, {
            step_order: step.order,
            status: 'waiting_approval',
            started_at: new Date().toISOString(),
          });
          await deps.store.updateExecution(tenantId, executionId, {
            status: 'paused',
            step_results: stepResults,
            current_step: i,
          });
          return;
        }
      }

      const maxAttempts = step.on_failure === 'retry' ? Math.max(step.max_retries, 0) + 1 : 1;
      let attempt = 0;
      let lastResult: CommandExecutionResult | null = null;
      let succeeded = false;

      while (attempt < maxAttempts) {
        if (attempt > 0) {
          const backoffMs = Math.min(60000, 1000 * Math.pow(2, attempt - 1));
          await sleep(backoffMs);
        }

        stepResults = upsertStepResult(stepResults, {
          step_order: step.order,
          status: 'running',
          started_at: new Date().toISOString(),
        });
        await deps.store.updateExecution(tenantId, executionId, { step_results: stepResults });

        lastResult = await deps.commandExecutor({
          tenantId,
          agentId: execution.agent_id,
          prompt: step.prompt,
          timeoutSeconds: step.timeout_seconds,
        });

        const success =
          lastResult.status !== 'timeout'
          && evaluateSuccessCondition(step.success_condition, lastResult.output, lastResult.exit_code);

        if (success) {
          succeeded = true;
          stepResults = upsertStepResult(stepResults, {
            step_order: step.order,
            status: 'success',
            output: lastResult.output ?? undefined,
            command_id: lastResult.command_id,
            completed_at: new Date().toISOString(),
          });
          await deps.store.updateExecution(tenantId, executionId, {
            step_results: stepResults,
            current_step: i + 1,
          });
          break;
        }

        attempt++;
      }

      if (succeeded) {
        continue;
      }

      stepResults = upsertStepResult(stepResults, {
        step_order: step.order,
        status: 'failure',
        output: lastResult?.output ?? undefined,
        command_id: lastResult?.command_id,
        error: lastResult?.status === 'timeout' ? 'timeout' : 'step_failed',
        completed_at: new Date().toISOString(),
      });

      if (step.on_failure === 'skip') {
        await deps.store.updateExecution(tenantId, executionId, {
          step_results: stepResults,
          current_step: i + 1,
        });
        continue;
      }

      await deps.store.updateExecution(tenantId, executionId, {
        status: 'failed',
        step_results: stepResults,
        current_step: i,
        completed_at: new Date().toISOString(),
      });
      return;
    }

    await deps.store.updateExecution(tenantId, executionId, {
      status: 'completed',
      current_step: steps.length,
      step_results: stepResults,
      completed_at: new Date().toISOString(),
    });
  }

  async function resumeExecution({
    tenantId,
    executionId,
    decision,
  }: {
    tenantId: string;
    executionId: string;
    decision: 'approved' | 'rejected';
  }): Promise<void> {
    const execution = await deps.store.getExecution(tenantId, executionId);
    if (!execution) return;

    if (decision === 'rejected') {
      await deps.store.updateExecution(tenantId, executionId, {
        status: 'cancelled',
        completed_at: new Date().toISOString(),
      });
      return;
    }

    if (!deps.store.getRunbook) {
      return;
    }

    const runbook = await deps.store.getRunbook(tenantId, execution.runbook_id);
    if (!runbook) return;

    await runExecution({ tenantId, executionId, runbook, resume: true });
  }

  return { runExecution, resumeExecution };
}

export function createDefaultCommandExecutor(deps: {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; error: Function };
  sleep?: (ms: number) => Promise<void>;
}): CommandExecutor {
  const sleep = deps.sleep ?? DEFAULT_SLEEP;

  return async ({ tenantId, agentId, prompt, timeoutSeconds }) => {
    const { command } = await enqueueCommand(
      { pool: deps.pool, publishToServiceBus: deps.publishToServiceBus, logger: deps.logger },
      { agent_id: agentId, tenant_id: tenantId, command: prompt, timeout_seconds: timeoutSeconds },
    );

    const deadline = Date.now() + timeoutSeconds * 1000;
    while (Date.now() < deadline) {
      const row = await withTenantContext(deps.pool, tenantId, async (client) => {
        return findCommandById(client, command.id);
      });

      if (row && row.status !== 'pending') {
        return {
          command_id: row.id,
          output: row.output,
          exit_code: row.exit_code,
          status: row.status === 'success' ? 'success' : 'failure',
        };
      }

      await sleep(500);
    }

    return {
      command_id: command.id,
      output: null,
      exit_code: null,
      status: 'timeout',
    };
  };
}
