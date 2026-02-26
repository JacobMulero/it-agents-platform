import type pg from 'pg';
import type { AgentRow } from '../services/registration/registration-validator.js';

export interface CreateAgentData {
  tenant_id: string;
  name: string;
  hostname: string;
  fingerprint: string;
  os_info: Record<string, string>;
  version: string;
  api_key_hash: string;
}

export async function findAgentByFingerprint(
  client: pg.PoolClient,
  tenantId: string,
  fingerprint: string,
): Promise<AgentRow | null> {
  const { rows } = await client.query<AgentRow>(
    'SELECT id, tenant_id, fingerprint FROM agents WHERE tenant_id = $1 AND fingerprint = $2',
    [tenantId, fingerprint],
  );
  return rows[0] ?? null;
}

export async function createAgent(
  client: pg.PoolClient,
  data: CreateAgentData,
): Promise<AgentRow> {
  const { rows } = await client.query<AgentRow>(
    `INSERT INTO agents (tenant_id, name, hostname, fingerprint, os_info, version, api_key_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, tenant_id, fingerprint`,
    [data.tenant_id, data.name, data.hostname, data.fingerprint, JSON.stringify(data.os_info), data.version, data.api_key_hash],
  );
  return rows[0];
}

export async function countAgentsByTenant(
  client: pg.PoolClient,
  tenantId: string,
): Promise<number> {
  const { rows } = await client.query<{ count: string }>(
    'SELECT COUNT(*)::text AS count FROM agents WHERE tenant_id = $1',
    [tenantId],
  );
  return parseInt(rows[0].count, 10);
}

export interface HeartbeatAgentRow {
  id: string;
  tenant_id: string;
  status: string;
}

export async function updateHeartbeat(
  client: pg.PoolClient,
  agentId: string,
  timestamp: string,
  _metrics: Record<string, unknown>,
): Promise<HeartbeatAgentRow | null> {
  const { rows } = await client.query<HeartbeatAgentRow>(
    `UPDATE agents
     SET last_heartbeat_at = GREATEST($2::timestamptz, last_heartbeat_at),
         status = CASE WHEN status = 'maintenance' THEN status ELSE 'online' END,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, tenant_id, status`,
    [agentId, timestamp],
  );
  return rows[0] ?? null;
}

export interface ExpiredAgentRow {
  id: string;
  tenant_id: string;
  status: string;
}

export async function findExpiredAgents(
  client: pg.PoolClient,
  ttlSeconds: number,
): Promise<ExpiredAgentRow[]> {
  const { rows } = await client.query<ExpiredAgentRow>(
    `SELECT id, tenant_id, status FROM agents
     WHERE status IN ('online', 'busy')
       AND last_heartbeat_at < NOW() - make_interval(secs => $1)`,
    [ttlSeconds],
  );
  return rows;
}

export async function updateAgentName(
  client: pg.PoolClient,
  agentId: string,
  name: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE agents SET name = $2, updated_at = NOW() WHERE id = $1`,
    [agentId, name],
  );
  return (rowCount ?? 0) > 0;
}

export async function markAgentOffline(
  client: pg.PoolClient,
  agentId: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `UPDATE agents SET status = 'offline', updated_at = NOW()
     WHERE id = $1 AND status IN ('online', 'busy')`,
    [agentId],
  );
  return (rowCount ?? 0) > 0;
}
