import type pg from 'pg';
import type { DependencyDiscoveryMethod, ServiceDependencyEdge, ServiceDependencyNode } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface ServiceDependencyInputRow {
  tenant_id: string;
  source_agent_id: string;
  target_agent_id: string;
  service_name: string;
  port: number;
  discovery_method: DependencyDiscoveryMethod;
  last_seen: string;
}

export async function upsertServiceDependency(
  pool: pg.Pool,
  tenantId: string,
  input: ServiceDependencyInputRow,
): Promise<ServiceDependencyEdge> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ServiceDependencyEdge>(
      `INSERT INTO service_dependencies
         (tenant_id, source_agent_id, target_agent_id, service_name, port, discovery_method, last_seen, active, removed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, true, NULL)
       ON CONFLICT (tenant_id, source_agent_id, target_agent_id, service_name, port, discovery_method)
       DO UPDATE SET
         last_seen = EXCLUDED.last_seen,
         active = true,
         removed_at = NULL,
         updated_at = NOW()
       RETURNING *`,
      [
        tenantId,
        input.source_agent_id,
        input.target_agent_id,
        input.service_name,
        input.port,
        input.discovery_method,
        input.last_seen,
      ],
    );

    return rows[0];
  });
}

export async function listServiceDependenciesBySource(
  pool: pg.Pool,
  tenantId: string,
  sourceAgentId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<ServiceDependencyEdge[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions = ['tenant_id = $1', 'source_agent_id = $2'];
    const params: unknown[] = [tenantId, sourceAgentId];

    if (opts.activeOnly) {
      conditions.push('active = true');
    }

    const { rows } = await client.query<ServiceDependencyEdge>(
      `SELECT * FROM service_dependencies WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`,
      params,
    );

    return rows;
  });
}

export async function listServiceDependenciesByTarget(
  pool: pg.Pool,
  tenantId: string,
  targetAgentId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<ServiceDependencyEdge[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions = ['tenant_id = $1', 'target_agent_id = $2'];
    const params: unknown[] = [tenantId, targetAgentId];

    if (opts.activeOnly) {
      conditions.push('active = true');
    }

    const { rows } = await client.query<ServiceDependencyEdge>(
      `SELECT * FROM service_dependencies WHERE ${conditions.join(' AND ')} ORDER BY updated_at DESC`,
      params,
    );

    return rows;
  });
}

export async function listActiveServiceDependencies(
  pool: pg.Pool,
  tenantId: string,
): Promise<ServiceDependencyEdge[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ServiceDependencyEdge>(
      `SELECT * FROM service_dependencies
       WHERE tenant_id = $1 AND active = true
       ORDER BY updated_at DESC`,
      [tenantId],
    );
    return rows;
  });
}

export async function deactivateServiceDependencies(
  pool: pg.Pool,
  tenantId: string,
  ids: string[],
  removedAt: string,
): Promise<void> {
  if (ids.length === 0) return;

  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE service_dependencies
       SET active = false, removed_at = $3, updated_at = NOW()
       WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, ids, removedAt],
    );
  });
}

export async function listAgentsForDependencies(
  pool: pg.Pool,
  tenantId: string,
  agentIds: string[],
): Promise<ServiceDependencyNode[]> {
  if (agentIds.length === 0) return [];

  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ServiceDependencyNode>(
      `SELECT id AS agent_id, name, status
       FROM agents
       WHERE tenant_id = $1 AND id = ANY($2::uuid[])`,
      [tenantId, agentIds],
    );
    return rows;
  });
}
