import type pg from 'pg';
import type { CommandStatus, CommandType } from '@it-agents/shared';

export interface CommandRow {
  id: string;
  agent_id: string;
  tenant_id: string;
  command: string;
  status: CommandStatus;
  idempotency_key: string | null;
  timeout_seconds: number;
  ttl_seconds: number;
  expires_at: string;
  output: string | null;
  exit_code: number | null;
  error_message: string | null;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  metadata: Record<string, unknown> | null;
  type: CommandType;
}

export interface CreateCommandData {
  agent_id: string;
  tenant_id: string;
  command: string;
  timeout_seconds?: number;
  ttl_seconds?: number;
  idempotency_key?: string;
  metadata?: Record<string, unknown>;
  type?: CommandType;
}

export async function createCommand(
  client: pg.PoolClient,
  data: CreateCommandData,
): Promise<CommandRow> {
  const timeout = data.timeout_seconds ?? 300;
  const ttl = data.ttl_seconds ?? 3600;
  const type = data.type ?? 'command';

  const { rows } = await client.query<CommandRow>(
    `INSERT INTO commands (agent_id, tenant_id, command, timeout_seconds, ttl_seconds, idempotency_key, metadata, expires_at, type)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW() + make_interval(secs => $8), $9)
     RETURNING *`,
    [
      data.agent_id,
      data.tenant_id,
      data.command,
      timeout,
      ttl,
      data.idempotency_key ?? null,
      data.metadata ? JSON.stringify(data.metadata) : null,
      ttl,
      type,
    ],
  );
  return rows[0];
}

export async function findCommandById(
  client: pg.PoolClient,
  commandId: string,
): Promise<CommandRow | null> {
  const { rows } = await client.query<CommandRow>(
    'SELECT * FROM commands WHERE id = $1',
    [commandId],
  );
  return rows[0] ?? null;
}

export async function findCommandByIdempotencyKey(
  client: pg.PoolClient,
  tenantId: string,
  idempotencyKey: string,
): Promise<CommandRow | null> {
  const { rows } = await client.query<CommandRow>(
    'SELECT * FROM commands WHERE tenant_id = $1 AND idempotency_key = $2',
    [tenantId, idempotencyKey],
  );
  return rows[0] ?? null;
}

export async function findPendingCommandsByAgent(
  client: pg.PoolClient,
  agentId: string,
): Promise<CommandRow[]> {
  const { rows } = await client.query<CommandRow>(
    `SELECT * FROM commands
     WHERE agent_id = $1 AND status = 'pending'
     ORDER BY created_at ASC`,
    [agentId],
  );
  return rows;
}

export async function updateCommandStatus(
  client: pg.PoolClient,
  commandId: string,
  status: CommandStatus,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE commands SET status = $2, updated_at = NOW() WHERE id = $1`,
    [commandId, status],
  );
  return (rowCount ?? 0) > 0;
}

export interface ListCommandsOptions {
  agentId: string;
  status?: CommandStatus;
  limit?: number;
  offset?: number;
}

export async function listCommandsByAgent(
  client: pg.PoolClient,
  options: ListCommandsOptions,
): Promise<{ rows: CommandRow[]; total: number }> {
  const { agentId, status, limit = 20, offset = 0 } = options;

  const conditions = ['agent_id = $1'];
  const params: unknown[] = [agentId];

  if (status) {
    params.push(status);
    conditions.push(`status = $${params.length}`);
  }

  const where = conditions.join(' AND ');

  const countResult = await client.query<{ total: number }>(
    `SELECT COUNT(*)::int AS total FROM commands WHERE ${where}`,
    params,
  );

  params.push(limit, offset);
  const dataResult = await client.query<CommandRow>(
    `SELECT * FROM commands WHERE ${where} ORDER BY created_at DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params,
  );

  return { rows: dataResult.rows, total: countResult.rows[0].total };
}

export async function cancelCommand(
  client: pg.PoolClient,
  commandId: string,
): Promise<'cancelled' | 'not_found' | 'not_pending'> {
  const existing = await findCommandById(client, commandId);
  if (!existing) return 'not_found';
  if (existing.status !== 'pending') return 'not_pending';

  await client.query(
    `UPDATE commands SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND status = 'pending'`,
    [commandId],
  );
  return 'cancelled';
}

export async function expirePendingCommands(
  client: pg.PoolClient,
): Promise<number> {
  const { rowCount } = await client.query(
    `UPDATE commands SET status = 'expired', updated_at = NOW()
     WHERE status = 'pending' AND expires_at < NOW()`,
  );
  return rowCount ?? 0;
}
