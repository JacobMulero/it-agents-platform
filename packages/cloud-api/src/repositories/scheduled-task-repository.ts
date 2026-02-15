import type pg from 'pg';

export interface ScheduledTaskRow {
  id: string;
  agent_id: string;
  tenant_id: string;
  name: string;
  prompt: string;
  prompt_version: number;
  schedule_type: 'at' | 'every' | 'cron';
  schedule_value: string;
  timeout_seconds: number;
  mode: 'analysis' | 'action' | 'maintenance';
  model: 'fast' | 'standard' | 'deep';
  max_retries: number;
  backoff_base_seconds: number;
  backoff_cap_seconds: number;
  enabled: boolean;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface CreateScheduledTaskData {
  agent_id: string;
  tenant_id: string;
  name: string;
  prompt: string;
  prompt_version?: number;
  schedule_type: 'at' | 'every' | 'cron';
  schedule_value: string;
  timeout_seconds?: number;
  mode?: 'analysis' | 'action' | 'maintenance';
  model?: 'fast' | 'standard' | 'deep';
  max_retries?: number;
  backoff_base_seconds?: number;
  backoff_cap_seconds?: number;
}

export async function createScheduledTask(
  client: pg.PoolClient,
  data: CreateScheduledTaskData,
): Promise<ScheduledTaskRow> {
  const { rows } = await client.query<ScheduledTaskRow>(
    `INSERT INTO scheduled_tasks (agent_id, tenant_id, name, prompt, prompt_version, schedule_type, schedule_value, timeout_seconds, mode, model, max_retries, backoff_base_seconds, backoff_cap_seconds)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
     RETURNING *`,
    [
      data.agent_id, data.tenant_id, data.name, data.prompt,
      data.prompt_version ?? 1, data.schedule_type, data.schedule_value,
      data.timeout_seconds ?? 300, data.mode ?? 'analysis', data.model ?? 'fast',
      data.max_retries ?? 3, data.backoff_base_seconds ?? 60, data.backoff_cap_seconds ?? 3600,
    ],
  );
  return rows[0];
}

export async function findScheduledTaskById(
  client: pg.PoolClient,
  taskId: string,
): Promise<ScheduledTaskRow | null> {
  const { rows } = await client.query<ScheduledTaskRow>(
    'SELECT * FROM scheduled_tasks WHERE id = $1 AND deleted_at IS NULL',
    [taskId],
  );
  return rows[0] ?? null;
}

export interface ListScheduledTasksOptions {
  agentId: string;
  enabled?: boolean;
  scheduleType?: string;
  limit?: number;
  offset?: number;
}

export async function listScheduledTasksByAgent(
  client: pg.PoolClient,
  options: ListScheduledTasksOptions,
): Promise<{ rows: ScheduledTaskRow[]; total: number }> {
  const { agentId, enabled, scheduleType, limit = 20, offset = 0 } = options;

  const conditions = ['agent_id = $1', 'deleted_at IS NULL'];
  const params: unknown[] = [agentId];

  if (enabled !== undefined) {
    params.push(enabled);
    conditions.push(`enabled = $${params.length}`);
  }
  if (scheduleType) {
    params.push(scheduleType);
    conditions.push(`schedule_type = $${params.length}`);
  }

  const where = conditions.join(' AND ');

  const countResult = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM scheduled_tasks WHERE ${where}`,
    params,
  );

  params.push(limit, offset);
  const dataResult = await client.query<ScheduledTaskRow>(
    `SELECT * FROM scheduled_tasks WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return { rows: dataResult.rows, total: countResult.rows[0].total };
}

export async function updateScheduledTask(
  client: pg.PoolClient,
  taskId: string,
  data: Partial<Pick<ScheduledTaskRow, 'name' | 'prompt' | 'prompt_version' | 'schedule_type' | 'schedule_value' | 'timeout_seconds' | 'mode' | 'model' | 'max_retries' | 'backoff_base_seconds' | 'backoff_cap_seconds' | 'enabled'>>,
): Promise<ScheduledTaskRow | null> {
  const fields: string[] = [];
  const params: unknown[] = [];
  let idx = 1;

  for (const [key, value] of Object.entries(data)) {
    if (value !== undefined) {
      fields.push(`${key} = $${idx}`);
      params.push(value);
      idx++;
    }
  }

  if (fields.length === 0) return findScheduledTaskById(client, taskId);

  fields.push(`updated_at = NOW()`);
  params.push(taskId);

  const { rows } = await client.query<ScheduledTaskRow>(
    `UPDATE scheduled_tasks SET ${fields.join(', ')} WHERE id = $${idx} AND deleted_at IS NULL RETURNING *`,
    params,
  );
  return rows[0] ?? null;
}

export async function softDeleteScheduledTask(
  client: pg.PoolClient,
  taskId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    'UPDATE scheduled_tasks SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL',
    [taskId],
  );
  return (rowCount ?? 0) > 0;
}

export async function countActiveTasksByAgent(
  client: pg.PoolClient,
  agentId: string,
): Promise<number> {
  const { rows } = await client.query<{ count: number }>(
    'SELECT COUNT(*)::int AS count FROM scheduled_tasks WHERE agent_id = $1 AND deleted_at IS NULL',
    [agentId],
  );
  return rows[0].count;
}

export interface TaskExecutionData {
  task_id: string;
  tenant_id: string;
  status: string;
  mode: string;
  model: string;
  prompt_version: number;
  duration_ms?: number;
  output_preview?: string;
}

export interface TaskExecutionRow {
  id: string;
  task_id: string;
  tenant_id: string;
  status: string;
  mode: string;
  model: string;
  prompt_version: number;
  duration_ms: number | null;
  output_preview: string | null;
  run_at: string;
}

export async function insertTaskExecution(
  client: pg.PoolClient,
  data: TaskExecutionData,
): Promise<TaskExecutionRow> {
  const { rows } = await client.query<TaskExecutionRow>(
    `INSERT INTO task_executions (task_id, tenant_id, status, mode, model, prompt_version, duration_ms, output_preview)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING *`,
    [data.task_id, data.tenant_id, data.status, data.mode, data.model, data.prompt_version, data.duration_ms ?? null, data.output_preview ?? null],
  );
  return rows[0];
}

export interface ListExecutionsOptions {
  taskId: string;
  limit?: number;
  offset?: number;
}

export async function listTaskExecutions(
  client: pg.PoolClient,
  options: ListExecutionsOptions,
): Promise<{ rows: TaskExecutionRow[]; total: number }> {
  const { taskId, limit = 20, offset = 0 } = options;

  const countResult = await client.query<{ total: number }>(
    'SELECT COUNT(*)::int AS total FROM task_executions WHERE task_id = $1',
    [taskId],
  );

  const dataResult = await client.query<TaskExecutionRow>(
    'SELECT * FROM task_executions WHERE task_id = $1 ORDER BY run_at DESC LIMIT $2 OFFSET $3',
    [taskId, limit, offset],
  );

  return { rows: dataResult.rows, total: countResult.rows[0].total };
}
