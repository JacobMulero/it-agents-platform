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
