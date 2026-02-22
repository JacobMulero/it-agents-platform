import type pg from 'pg';
import type { Incident, IncidentStatus, AlertSeverity } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface IncidentRow {
  id: string;
  tenant_id: string;
  title: string;
  severity: AlertSeverity;
  status: IncidentStatus;
  alert_ids: string[];
  agent_ids: string[];
  correlation_reason: string;
  created_at: string;
  resolved_at: string | null;
}

function rowToIncident(row: IncidentRow): Incident {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    title: row.title,
    severity: row.severity,
    status: row.status,
    alert_ids: row.alert_ids ?? [],
    agent_ids: row.agent_ids ?? [],
    correlation_reason: row.correlation_reason,
    created_at: new Date(row.created_at).toISOString(),
    resolved_at: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
  };
}

export interface CreateIncidentInput {
  title: string;
  severity: AlertSeverity;
  status?: IncidentStatus;
  alert_ids: string[];
  agent_ids: string[];
  correlation_reason: string;
}

export async function createIncident(
  pool: pg.Pool,
  tenantId: string,
  input: CreateIncidentInput,
): Promise<Incident> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<IncidentRow>(
      `INSERT INTO incidents
         (tenant_id, title, severity, status, alert_ids, agent_ids, correlation_reason)
       VALUES ($1, $2, $3, $4, $5::uuid[], $6::uuid[], $7)
       RETURNING *`,
      [
        tenantId,
        input.title,
        input.severity,
        input.status ?? 'active',
        input.alert_ids,
        input.agent_ids,
        input.correlation_reason,
      ],
    );
    return rowToIncident(rows[0]);
  });
}

export async function findIncidentById(
  pool: pg.Pool,
  tenantId: string,
  incidentId: string,
): Promise<Incident | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<IncidentRow>(
      'SELECT * FROM incidents WHERE id = $1',
      [incidentId],
    );
    return rows[0] ? rowToIncident(rows[0]) : null;
  });
}

export async function findActiveIncidentByReason(
  pool: pg.Pool,
  tenantId: string,
  correlationReason: string,
): Promise<Incident | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<IncidentRow>(
      `SELECT * FROM incidents
       WHERE correlation_reason = $1 AND status IN ('active', 'acknowledged')
       ORDER BY created_at DESC
       LIMIT 1`,
      [correlationReason],
    );
    return rows[0] ? rowToIncident(rows[0]) : null;
  });
}

export interface ListIncidentsOptions {
  status?: IncidentStatus;
  severity?: AlertSeverity;
  created_after?: string;
  created_before?: string;
  limit?: number;
  offset?: number;
}

export async function listIncidents(
  pool: pg.Pool,
  tenantId: string,
  opts: ListIncidentsOptions = {},
): Promise<{ rows: Incident[]; total: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let idx = 2;

    if (opts.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
    if (opts.severity) { conditions.push(`severity = $${idx++}`); params.push(opts.severity); }
    if (opts.created_after) { conditions.push(`created_at >= $${idx++}`); params.push(new Date(opts.created_after)); }
    if (opts.created_before) { conditions.push(`created_at <= $${idx++}`); params.push(new Date(opts.created_before)); }

    const where = conditions.join(' AND ');
    const limit = Math.min(opts.limit ?? 50, 200);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM incidents WHERE ${where}`,
      params,
    );

    params.push(limit, offset);
    const dataResult = await client.query<IncidentRow>(
      `SELECT * FROM incidents WHERE ${where} ORDER BY created_at DESC LIMIT $${idx++} OFFSET $${idx}`,
      params,
    );

    return {
      rows: dataResult.rows.map(rowToIncident),
      total: countResult.rows[0]?.total ?? 0,
    };
  });
}

export interface UpdateIncidentInput {
  title?: string;
  status?: IncidentStatus;
  alert_ids?: string[];
  agent_ids?: string[];
  resolved_at?: string | null;
}

export async function updateIncident(
  pool: pg.Pool,
  tenantId: string,
  incidentId: string,
  input: UpdateIncidentInput,
): Promise<Incident | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.title !== undefined) { fields.push(`title = $${idx++}`); params.push(input.title); }
    if (input.status !== undefined) { fields.push(`status = $${idx++}`); params.push(input.status); }
    if (input.alert_ids !== undefined) { fields.push(`alert_ids = $${idx++}::uuid[]`); params.push(input.alert_ids); }
    if (input.agent_ids !== undefined) { fields.push(`agent_ids = $${idx++}::uuid[]`); params.push(input.agent_ids); }
    if ('resolved_at' in input) { fields.push(`resolved_at = $${idx++}`); params.push(input.resolved_at ? new Date(input.resolved_at) : null); }

    if (fields.length === 0) return findIncidentById(pool, tenantId, incidentId);

    params.push(incidentId);
    const { rows } = await client.query<IncidentRow>(
      `UPDATE incidents SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ? rowToIncident(rows[0]) : null;
  });
}

export async function listActiveIncidents(
  pool: pg.Pool,
  tenantId: string,
): Promise<Incident[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<IncidentRow>(
      `SELECT * FROM incidents WHERE status IN ('active', 'acknowledged') ORDER BY created_at DESC`,
    );
    return rows.map(rowToIncident);
  });
}
