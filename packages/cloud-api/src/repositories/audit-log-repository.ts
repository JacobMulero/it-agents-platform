import type pg from 'pg';
import type { AuditAction, AuditActorType, AuditLogEntry, AuditLogFilters } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface AuditLogRow {
  id: string;
  tenant_id: string;
  timestamp: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  action: AuditAction;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
}

function clampLimit(limit?: number): number {
  const defaultLimit = 50;
  if (!limit || Number.isNaN(limit)) return defaultLimit;
  return Math.min(Math.max(limit, 1), 200);
}

function clampOffset(offset?: number): number {
  if (!offset || Number.isNaN(offset)) return 0;
  return Math.max(offset, 0);
}

function buildFilters(tenantId: string, filters: AuditLogFilters): { where: string; params: unknown[] } {
  const conditions: string[] = ['tenant_id = $1'];
  const params: unknown[] = [tenantId];
  let idx = 2;

  if (filters.actor_id) {
    conditions.push(`actor_id = $${idx++}`);
    params.push(filters.actor_id);
  }
  if (filters.action) {
    conditions.push(`action = $${idx++}`);
    params.push(filters.action);
  }
  if (filters.resource_type) {
    conditions.push(`resource_type = $${idx++}`);
    params.push(filters.resource_type);
  }
  if (filters.from) {
    conditions.push(`timestamp >= $${idx++}`);
    params.push(filters.from);
  }
  if (filters.to) {
    conditions.push(`timestamp <= $${idx++}`);
    params.push(filters.to);
  }

  return { where: conditions.join(' AND '), params };
}

export async function listAuditLogs(
  pool: pg.Pool,
  tenantId: string,
  filters: AuditLogFilters,
): Promise<{ rows: AuditLogEntry[]; total: number; limit: number; offset: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { where, params } = buildFilters(tenantId, filters);
    const limit = clampLimit(filters.limit);
    const offset = clampOffset(filters.offset);

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM audit_log WHERE ${where}`,
      params,
    );

    const dataResult = await client.query<AuditLogRow>(
      `SELECT * FROM audit_log WHERE ${where} ORDER BY timestamp DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0, limit, offset };
  });
}

export async function exportAuditLogs(
  pool: pg.Pool,
  tenantId: string,
  filters: AuditLogFilters,
): Promise<AuditLogEntry[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { where, params } = buildFilters(tenantId, filters);

    const { rows } = await client.query<AuditLogRow>(
      `SELECT * FROM audit_log WHERE ${where} ORDER BY timestamp DESC`,
      params,
    );
    return rows;
  });
}

export async function insertAuditLog(
  pool: pg.Pool,
  tenantId: string,
  entry: {
    actor_type: AuditActorType;
    actor_id: string | null;
    action: AuditAction;
    resource_type: string;
    resource_id: string | null;
    details?: Record<string, unknown>;
    ip_address?: string | null;
    user_agent?: string | null;
  },
): Promise<AuditLogRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AuditLogRow>(
      `INSERT INTO audit_log (tenant_id, actor_type, actor_id, action, resource_type, resource_id, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        tenantId,
        entry.actor_type,
        entry.actor_id,
        entry.action,
        entry.resource_type,
        entry.resource_id,
        JSON.stringify(entry.details ?? {}),
        entry.ip_address ?? null,
        entry.user_agent ?? null,
      ],
    );
    return rows[0];
  });
}
