import type pg from 'pg';
import type {
  RunbookStep,
  RunbookFailureAction,
  RunbookExecutionStatus,
  RunbookConditionType,
} from '@it-agents/shared';
import {
  createRunbook as createRunbookRepo,
  findRunbookById,
  listRunbooks as listRunbooksRepo,
  updateRunbook as updateRunbookRepo,
  deleteRunbook as deleteRunbookRepo,
  createRunbookExecution,
  findActiveRunbookExecutionByAgent,
  listRunbookExecutions as listExecutionsRepo,
  updateRunbookExecution,
  findRunbookExecutionById,
} from '../../repositories/runbook-repository.js';
import type {
  RunbookRow,
  RunbookExecutionRow,
} from '../../repositories/runbook-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { createApprovalRequest } from '../../repositories/approval-request-repository.js';
import { createRunbookExecutionEngine, createDefaultCommandExecutor } from './runbook-execution-engine.js';

const VALID_ON_FAILURE: RunbookFailureAction[] = ['stop', 'skip', 'retry'];
const VALID_CONDITION_TYPES: RunbookConditionType[] = [
  'always',
  'previous_step_succeeded',
  'output_contains',
  'output_not_contains',
];

const SUCCESS_CONDITION_PATTERNS = [
  /^exit_code\s*==\s*0$/i,
  /^output_contains\(["'](.+)["']\)$/i,
  /^output_not_contains\(["'](.+)["']\)$/i,
];

export interface RunbookServiceDeps {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; error: Function; warn: Function };
  engine?: { runExecution: Function; resumeExecution?: Function };
}

export interface CreateRunbookInput {
  tenantId: string;
  name: string;
  description?: string;
  steps: Partial<RunbookStep>[];
  enabled?: boolean;
}

export interface UpdateRunbookInput {
  name?: string;
  description?: string | null;
  steps?: Partial<RunbookStep>[];
  enabled?: boolean;
}

export interface ExecuteRunbookInput {
  tenantId: string;
  runbookId: string;
  agentId: string;
}

function normalizeSteps(steps: Partial<RunbookStep>[]): { steps?: RunbookStep[]; error?: string } {
  if (!Array.isArray(steps) || steps.length === 0) {
    return { error: 'steps must contain at least one step' };
  }

  const normalized: RunbookStep[] = [];
  for (const step of steps) {
    if (typeof step.order !== 'number' || step.order < 1) {
      return { error: 'each step must have a valid order' };
    }
    if (!step.name || typeof step.name !== 'string' || step.name.trim().length === 0) {
      return { error: 'each step must have a name' };
    }
    if (!step.prompt || typeof step.prompt !== 'string' || step.prompt.trim().length === 0) {
      return { error: 'each step must have a non-empty prompt' };
    }
    if (!step.on_failure || !VALID_ON_FAILURE.includes(step.on_failure)) {
      return { error: 'on_failure must be stop, skip, or retry' };
    }
    const maxRetries = step.max_retries ?? 3;
    if (typeof maxRetries !== 'number' || maxRetries < 0) {
      return { error: 'max_retries must be a non-negative number' };
    }
    const timeoutSeconds = step.timeout_seconds ?? 300;
    if (typeof timeoutSeconds !== 'number' || timeoutSeconds < 10 || timeoutSeconds > 3600) {
      return { error: 'timeout_seconds must be between 10 and 3600' };
    }
    const requiresApproval = step.requires_approval ?? false;
    if (typeof requiresApproval !== 'boolean') {
      return { error: 'requires_approval must be boolean' };
    }
    if (step.success_condition) {
      const matches = SUCCESS_CONDITION_PATTERNS.some((pattern) => pattern.test(step.success_condition!));
      if (!matches) {
        return { error: 'success_condition must use supported expressions' };
      }
    }
    if (step.condition) {
      if (!VALID_CONDITION_TYPES.includes(step.condition.type)) {
        return { error: 'condition.type is invalid' };
      }
      if ((step.condition.type === 'output_contains' || step.condition.type === 'output_not_contains')
        && (!step.condition.value || typeof step.condition.value !== 'string')) {
        return { error: 'condition.value is required for output conditions' };
      }
    }

    normalized.push({
      order: step.order,
      name: step.name,
      prompt: step.prompt,
      success_condition: step.success_condition,
      on_failure: step.on_failure,
      max_retries: maxRetries,
      timeout_seconds: timeoutSeconds,
      requires_approval: requiresApproval,
      condition: step.condition ?? { type: 'always' },
    });
  }

  const orders = normalized.map(s => s.order);
  const uniqueOrders = new Set(orders);
  if (uniqueOrders.size !== orders.length) {
    return { error: 'step order values must be unique' };
  }

  normalized.sort((a, b) => a.order - b.order);
  return { steps: normalized };
}

export async function createRunbook(
  deps: RunbookServiceDeps,
  input: CreateRunbookInput,
): Promise<{ runbook?: RunbookRow; error?: string; message?: string }> {
  const normalized = normalizeSteps(input.steps);
  if (normalized.error) {
    return { error: 'VALIDATION_ERROR', message: normalized.error };
  }

  const runbook = await createRunbookRepo(deps.pool, input.tenantId, {
    name: input.name,
    description: input.description,
    steps: normalized.steps!,
    enabled: input.enabled ?? true,
  });

  return { runbook };
}

export async function getRunbook(
  deps: RunbookServiceDeps,
  runbookId: string,
  tenantId?: string,
): Promise<RunbookRow | null> {
  if (!tenantId) return null;
  return findRunbookById(deps.pool, tenantId, runbookId);
}

export async function listRunbooks(
  deps: RunbookServiceDeps,
  tenantId: string,
  opts: { enabled?: boolean; limit?: number; offset?: number } = {},
): Promise<{ rows: RunbookRow[]; total: number }> {
  return listRunbooksRepo(deps.pool, tenantId, opts);
}

export async function updateRunbook(
  deps: RunbookServiceDeps,
  runbookId: string,
  tenantId: string,
  input: UpdateRunbookInput,
): Promise<{ runbook?: RunbookRow; error?: string; message?: string }> {
  const existing = await findRunbookById(deps.pool, tenantId, runbookId);
  if (!existing) {
    return { error: 'NOT_FOUND', message: 'Runbook not found' };
  }

  const update: Partial<RunbookRow> = {};
  if (input.name !== undefined) update.name = input.name;
  if ('description' in input) update.description = input.description ?? null;
  if (input.enabled !== undefined) update.enabled = input.enabled;

  if (input.steps !== undefined) {
    const normalized = normalizeSteps(input.steps);
    if (normalized.error) {
      return { error: 'VALIDATION_ERROR', message: normalized.error };
    }
    update.steps = normalized.steps!;
  }

  const updated = await updateRunbookRepo(deps.pool, tenantId, runbookId, update);
  if (!updated) {
    return { error: 'NOT_FOUND', message: 'Runbook not found' };
  }

  return { runbook: updated };
}

export async function deleteRunbook(
  deps: RunbookServiceDeps,
  runbookId: string,
  tenantId: string,
): Promise<{ deleted?: boolean; error?: string; message?: string }> {
  const deleted = await deleteRunbookRepo(deps.pool, tenantId, runbookId);
  if (!deleted) {
    return { error: 'NOT_FOUND', message: 'Runbook not found' };
  }
  return { deleted };
}

export async function executeRunbook(
  deps: RunbookServiceDeps,
  input: ExecuteRunbookInput,
): Promise<{ execution?: RunbookExecutionRow; error?: string; message?: string }> {
  const runbook = await findRunbookById(deps.pool, input.tenantId, input.runbookId);
  if (!runbook) {
    return { error: 'NOT_FOUND', message: 'Runbook not found' };
  }

  if (!runbook.enabled) {
    return { error: 'RUNBOOK_DISABLED', message: 'Cannot execute a disabled runbook' };
  }

  const agent = await withTenantContext(deps.pool, input.tenantId, async (client) => {
    const res = await client.query('SELECT id FROM agents WHERE id = $1', [input.agentId]);
    return res.rows[0] ?? null;
  });
  if (!agent) {
    return { error: 'AGENT_NOT_FOUND', message: 'Agent not found' };
  }

  const active = await findActiveRunbookExecutionByAgent(deps.pool, input.tenantId, input.agentId);
  if (active) {
    return { error: 'AGENT_BUSY', message: 'Agent already has a running runbook' };
  }

  const execution = await createRunbookExecution(deps.pool, input.tenantId, {
    runbook_id: runbook.id,
    agent_id: input.agentId,
    trigger: 'manual',
    trigger_id: null,
    status: 'running',
    current_step: 0,
    step_results: [],
  });

  const engine = deps.engine ?? createRunbookExecutionEngine({
    store: {
      getExecution: (tenantId, executionId) => findRunbookExecutionById(deps.pool, tenantId, executionId),
      updateExecution: (tenantId, executionId, updates) => updateRunbookExecution(deps.pool, tenantId, executionId, updates),
      getRunbook: (tenantId, runbookId) => findRunbookById(deps.pool, tenantId, runbookId),
      createApprovalRequest: (tenantId, request) => createApprovalRequest(deps.pool, tenantId, {
        agent_id: request.agent_id,
        tenant_id: tenantId,
        action: request.action,
        context: request.context,
        risk_level: 'high',
        timeout_minutes: 60,
      }),
    },
    commandExecutor: createDefaultCommandExecutor({
      pool: deps.pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger,
    }),
    logger: deps.logger,
  });

  Promise.resolve(
    engine.runExecution({ tenantId: input.tenantId, executionId: execution.id, runbook }),
  ).catch(async (error) => {
    deps.logger.error({ error: (error as Error).message, executionId: execution.id }, 'Runbook execution failed');
    try {
      await updateRunbookExecution(deps.pool, input.tenantId, execution.id, {
        status: 'failed',
        completed_at: new Date().toISOString(),
      });
    } catch (updateError) {
      deps.logger.error({ error: (updateError as Error).message, executionId: execution.id }, 'Failed to update execution status after error');
    }
  });

  return { execution };
}

export async function listRunbookExecutions(
  deps: RunbookServiceDeps,
  tenantId: string,
  runbookId: string,
  opts: {
    status?: RunbookExecutionStatus;
    agent_id?: string;
    started_after?: string;
    started_before?: string;
    limit?: number;
    offset?: number;
  } = {},
): Promise<{ rows: RunbookExecutionRow[]; total: number }> {
  return listExecutionsRepo(deps.pool, tenantId, runbookId, opts);
}
