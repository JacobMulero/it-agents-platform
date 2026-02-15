import type pg from 'pg';

export interface AgentConfigurationRow {
  id: string;
  agent_id: string;
  tenant_id: string;
  heartbeat_interval_ms: number;
  enabled_collectors: string[];
}

const DEFAULT_HEARTBEAT_INTERVAL_MS = 30_000;
const DEFAULT_ENABLED_COLLECTORS = ['cpu', 'memory', 'disk', 'network'];

export async function createAgentConfiguration(
  client: pg.PoolClient,
  agentId: string,
  tenantId: string,
): Promise<AgentConfigurationRow> {
  const { rows } = await client.query<AgentConfigurationRow>(
    `INSERT INTO agent_configurations (agent_id, tenant_id, heartbeat_interval_ms, enabled_collectors)
     VALUES ($1, $2, $3, $4)
     RETURNING id, agent_id, tenant_id, heartbeat_interval_ms, enabled_collectors`,
    [agentId, tenantId, DEFAULT_HEARTBEAT_INTERVAL_MS, JSON.stringify(DEFAULT_ENABLED_COLLECTORS)],
  );
  return rows[0];
}
