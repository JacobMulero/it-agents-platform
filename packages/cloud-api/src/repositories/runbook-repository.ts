import type pg from 'pg';
import type {
  RunbookStep,
  StepResult,
  RunbookTrigger,
  RunbookExecutionStatus,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface RunbookRow {
  id: string;
  tenant_id: string;
  name: string;
  description: string | null;
  steps: RunbookStep[];
  enabled: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateRunbookInput {
  name: string;
  description?: string | null;
  steps: RunbookStep[];
  enabled?: boolean;
}

export async function createRunbook(
  pool: pg.Pool,
  tenantId: string,
  input: CreateRunbookInput,
): Promise<RunbookRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookRow>(
      `INSERT INTO runbooks (tenant_id, name, description, steps, enabled)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [
        tenantId,
        input.name,
        input.description ?? null,
        JSON.stringify(input.steps),
        input.enabled ?? true,
      ],
    );
    return rows[0];
  });
}

export async function findRunbookById(
  pool: pg.Pool,
  tenantId: string,
  runbookId: string,
): Promise<RunbookRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookRow>(
      'SELECT * FROM runbooks WHERE id = $1',
      [runbookId],
    );
    return rows[0] ?? null;
  });
}

export async function listRunbooks(
  pool: pg.Pool,
  tenantId: string,
  opts: { enabled?: boolean; limit?: number; offset?: number } = {},
): Promise<{ rows: RunbookRow[]; total: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let idx = 2;

    if (opts.enabled !== undefined) {
      conditions.push(`enabled = $${idx++}`);
      params.push(opts.enabled);
    }

    const where = conditions.join(' AND ');
    const limit = Math.min(opts.limit ?? 20, 100);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM runbooks WHERE ${where}`,
      params,
    );

    params.push(limit, offset);
    const dataResult = await client.query<RunbookRow>(
      `SELECT * FROM runbooks WHERE ${where} ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx}`,
      params,
    );

    return { rows: dataResult.rows, total: countResult.rows[0].total };
  });
}

export async function updateRunbook(
  pool: pg.Pool,
  tenantId: string,
  runbookId: string,
  input: Partial<Pick<RunbookRow, 'name' | 'description' | 'steps' | 'enabled'>>,
): Promise<RunbookRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.name !== undefined) { fields.push(`name = $${idx++}`); params.push(input.name); }
    if ('description' in input) { fields.push(`description = $${idx++}`); params.push(input.description ?? null); }
    if (input.steps !== undefined) { fields.push(`steps = $${idx++}`); params.push(JSON.stringify(input.steps)); }
    if (input.enabled !== undefined) { fields.push(`enabled = $${idx++}`); params.push(input.enabled); }

    if (fields.length === 0) return findRunbookById(pool, tenantId, runbookId);

    fields.push('updated_at = NOW()');
    params.push(runbookId);

    const { rows } = await client.query<RunbookRow>(
      `UPDATE runbooks SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ?? null;
  });
}

export async function deleteRunbook(
  pool: pg.Pool,
  tenantId: string,
  runbookId: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      'DELETE FROM runbooks WHERE id = $1',
      [runbookId],
    );
    return (rowCount ?? 0) > 0;
  });
}

export interface RunbookExecutionRow {
  id: string;
  runbook_id: string;
  agent_id: string;
  tenant_id: string;
  trigger: RunbookTrigger;
  trigger_id: string | null;
  status: RunbookExecutionStatus;
  current_step: number;
  step_results: StepResult[];
  started_at: string;
  completed_at: string | null;
}

export interface CreateRunbookExecutionInput {
  runbook_id: string;
  agent_id: string;
  trigger: RunbookTrigger;
  trigger_id?: string | null;
  status: RunbookExecutionStatus;
  current_step: number;
  step_results: StepResult[];
}

export async function createRunbookExecution(
  pool: pg.Pool,
  tenantId: string,
  input: CreateRunbookExecutionInput,
): Promise<RunbookExecutionRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookExecutionRow>(
      `INSERT INTO runbook_executions
         (runbook_id, agent_id, tenant_id, trigger, trigger_id, status, current_step, step_results)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        input.runbook_id,
        input.agent_id,
        tenantId,
        input.trigger,
        input.trigger_id ?? null,
        input.status,
        input.current_step,
        JSON.stringify(input.step_results ?? []),
      ],
    );
    return rows[0];
  });
}

export async function findRunbookExecutionById(
  pool: pg.Pool,
  tenantId: string,
  executionId: string,
): Promise<RunbookExecutionRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookExecutionRow>(
      'SELECT * FROM runbook_executions WHERE id = $1',
      [executionId],
    );
    return rows[0] ?? null;
  });
}

export async function findActiveRunbookExecutionByAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<RunbookExecutionRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookExecutionRow>(
      `SELECT * FROM runbook_executions
       WHERE agent_id = $1 AND status IN ('running', 'paused')
       ORDER BY started_at DESC
       LIMIT 1`,
      [agentId],
    );
    return rows[0] ?? null;
  });
}

export async function updateRunbookExecutionStatus(
  pool: pg.Pool,
  tenantId: string,
  executionId: string,
  status: RunbookExecutionStatus,
): Promise<RunbookExecutionRow | null> {
  const completedStatuses: RunbookExecutionStatus[] = ['completed', 'failed', 'cancelled'];
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookExecutionRow>(
      `UPDATE runbook_executions
       SET status = $1,
           completed_at = CASE WHEN $1 = ANY($2::runbook_execution_status[]) THEN NOW() ELSE completed_at END
       WHERE id = $3
       RETURNING *`,
      [status, completedStatuses, executionId],
    );
    return rows[0] ?? null;
  });
}

export async function updateRunbookExecution(
  pool: pg.Pool,
  tenantId: string,
  executionId: string,
  updates: Partial<Pick<RunbookExecutionRow, 'status' | 'current_step' | 'step_results' | 'completed_at'>>,
): Promise<RunbookExecutionRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (updates.status !== undefined) {
      fields.push(`status = $${idx++}`);
      params.push(updates.status);
    }
    if (updates.current_step !== undefined) {
      fields.push(`current_step = $${idx++}`);
      params.push(updates.current_step);
    }
    if (updates.step_results !== undefined) {
      fields.push(`step_results = $${idx++}`);
      params.push(JSON.stringify(updates.step_results));
    }
    if ('completed_at' in updates) {
      fields.push(`completed_at = $${idx++}`);
      params.push(updates.completed_at ? new Date(updates.completed_at) : null);
    }

    if (updates.status && ['completed', 'failed', 'cancelled'].includes(updates.status) && !('completed_at' in updates)) {
      fields.push('completed_at = NOW()');
    }

    if (fields.length === 0) return findRunbookExecutionById(pool, tenantId, executionId);

    params.push(executionId);

    const { rows } = await client.query<RunbookExecutionRow>(
      `UPDATE runbook_executions SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ?? null;
  });
}

export interface ListRunbookExecutionsOptions {
  status?: RunbookExecutionStatus;
  agent_id?: string;
  started_after?: string;
  started_before?: string;
  limit?: number;
  offset?: number;
}

export async function listRunbookExecutions(
  pool: pg.Pool,
  tenantId: string,
  runbookId: string,
  opts: ListRunbookExecutionsOptions = {},
): Promise<{ rows: RunbookExecutionRow[]; total: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = ['runbook_id = $1'];
    const params: unknown[] = [runbookId];
    let idx = 2;

    if (opts.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
    if (opts.agent_id) { conditions.push(`agent_id = $${idx++}`); params.push(opts.agent_id); }
    if (opts.started_after) { conditions.push(`started_at >= $${idx++}`); params.push(opts.started_after); }
    if (opts.started_before) { conditions.push(`started_at <= $${idx++}`); params.push(opts.started_before); }

    const where = conditions.join(' AND ');
    const limit = Math.min(opts.limit ?? 20, 100);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM runbook_executions WHERE ${where}`,
      params,
    );

    params.push(limit, offset);

    const dataResult = await client.query<RunbookExecutionRow>(
      `SELECT * FROM runbook_executions WHERE ${where}
       ORDER BY started_at DESC LIMIT $${idx++} OFFSET $${idx}`,
      params,
    );

    return { rows: dataResult.rows, total: countResult.rows[0].total };
  });
}
