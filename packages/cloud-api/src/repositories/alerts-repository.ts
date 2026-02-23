import type pg from 'pg';
import type { Alert, AlertStatus, AlertSeverity, RemediationStatus, AlertResolvedBy } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface AlertRow {
  id: string;
  tenant_id: string;
  agent_id: string;
  rule_id: string;
  status: AlertStatus;
  severity: AlertSeverity;
  metric_name: string;
  metric_value: number | null;
  threshold_value: number | null;
  message: string;
  incident_id: string | null;
  ai_analysis: string | null;
  analyzed_at: string | null;
  analysis_command_id: string | null;
  remediation_status: RemediationStatus | null;
  remediation_error: string | null;
  flap_count: number;
  fired_at: string;
  resolved_at: string | null;
  resolved_by: AlertResolvedBy | null;
  acknowledged_at: string | null;
  acknowledged_by: string | null;
  created_at: string;
}

function rowToAlert(row: AlertRow): Alert {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    agent_id: row.agent_id,
    rule_id: row.rule_id,
    status: row.status,
    severity: row.severity,
    metric_name: row.metric_name,
    metric_value: row.metric_value,
    threshold_value: row.threshold_value,
    message: row.message,
    incident_id: row.incident_id,
    ai_analysis: row.ai_analysis,
    analyzed_at: row.analyzed_at ? new Date(row.analyzed_at).toISOString() : null,
    analysis_command_id: row.analysis_command_id,
    remediation_status: row.remediation_status,
    remediation_error: row.remediation_error,
    flap_count: row.flap_count,
    fired_at: new Date(row.fired_at).toISOString(),
    resolved_at: row.resolved_at ? new Date(row.resolved_at).toISOString() : null,
    resolved_by: row.resolved_by,
    acknowledged_at: row.acknowledged_at ? new Date(row.acknowledged_at).toISOString() : null,
    acknowledged_by: row.acknowledged_by,
    created_at: new Date(row.created_at).toISOString(),
  };
}

export interface InsertAlertInput {
  tenant_id: string;
  agent_id: string;
  rule_id: string;
  severity: AlertSeverity;
  metric_name: string;
  metric_value?: number | null;
  threshold_value?: number | null;
  message: string;
}

export async function insertAlert(
  pool: pg.Pool,
  tenantId: string,
  input: InsertAlertInput,
): Promise<Alert> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRow>(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, severity, metric_name, metric_value, threshold_value, message)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        input.tenant_id,
        input.agent_id,
        input.rule_id,
        input.severity,
        input.metric_name,
        input.metric_value ?? null,
        input.threshold_value ?? null,
        input.message,
      ],
    );
    return rowToAlert(rows[0]);
  });
}

export async function findAlertById(
  pool: pg.Pool,
  tenantId: string,
  id: string,
): Promise<Alert | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRow>(
      `SELECT * FROM alerts WHERE id = $1`,
      [id],
    );
    return rows[0] ? rowToAlert(rows[0]) : null;
  });
}

export interface ListAlertsOptions {
  status?: AlertStatus;
  severity?: AlertSeverity;
  agent_id?: string;
  group?: string;
  limit?: number;
  offset?: number;
}

export async function listAlerts(
  pool: pg.Pool,
  tenantId: string,
  opts: ListAlertsOptions = {},
): Promise<Alert[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let idx = 2;

    if (opts.status) { conditions.push(`status = $${idx++}`); params.push(opts.status); }
    if (opts.severity) { conditions.push(`severity = $${idx++}`); params.push(opts.severity); }
    if (opts.agent_id) { conditions.push(`agent_id = $${idx++}`); params.push(opts.agent_id); }
    if (opts.group) {
      conditions.push(`EXISTS (
        SELECT 1 FROM agent_groups ag
        JOIN groups g ON g.id = ag.group_id
        WHERE ag.tenant_id = $1 AND ag.agent_id = alerts.agent_id AND g.name = $${idx++}
      )`);
      params.push(opts.group);
    }

    const limit = Math.min(opts.limit ?? 100, 1000);
    const offset = opts.offset ?? 0;

    const { rows } = await client.query<AlertRow>(
      `SELECT * FROM alerts WHERE ${conditions.join(' AND ')}
       ORDER BY fired_at DESC LIMIT $${idx++} OFFSET $${idx}`,
      [...params, limit, offset],
    );
    return rows.map(rowToAlert);
  });
}

export interface UpdateAlertInput {
  status?: AlertStatus;
  resolved_at?: string | null;
  resolved_by?: AlertResolvedBy | null;
  acknowledged_at?: string | null;
  acknowledged_by?: string | null;
  incident_id?: string | null;
  ai_analysis?: string | null;
  analyzed_at?: string | null;
  analysis_command_id?: string | null;
  flap_count?: number;
  remediation_status?: RemediationStatus | null;
  remediation_error?: string | null;
}

export async function updateAlert(
  pool: pg.Pool,
  tenantId: string,
  id: string,
  input: UpdateAlertInput,
): Promise<Alert | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const sets: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.status !== undefined) { sets.push(`status = $${idx++}`); params.push(input.status); }
    if ('resolved_at' in input) { sets.push(`resolved_at = $${idx++}`); params.push(input.resolved_at ? new Date(input.resolved_at) : null); }
    if ('resolved_by' in input) { sets.push(`resolved_by = $${idx++}`); params.push(input.resolved_by ?? null); }
    if ('acknowledged_at' in input) { sets.push(`acknowledged_at = $${idx++}`); params.push(input.acknowledged_at ? new Date(input.acknowledged_at) : null); }
    if ('acknowledged_by' in input) { sets.push(`acknowledged_by = $${idx++}`); params.push(input.acknowledged_by); }
    if ('incident_id' in input) { sets.push(`incident_id = $${idx++}`); params.push(input.incident_id ?? null); }
    if ('ai_analysis' in input) { sets.push(`ai_analysis = $${idx++}`); params.push(input.ai_analysis); }
    if ('analyzed_at' in input) { sets.push(`analyzed_at = $${idx++}`); params.push(input.analyzed_at ? new Date(input.analyzed_at) : null); }
    if ('analysis_command_id' in input) { sets.push(`analysis_command_id = $${idx++}`); params.push(input.analysis_command_id); }
    if (input.flap_count !== undefined) { sets.push(`flap_count = $${idx++}`); params.push(input.flap_count); }
    if ('remediation_status' in input) { sets.push(`remediation_status = $${idx++}`); params.push(input.remediation_status ?? null); }
    if ('remediation_error' in input) { sets.push(`remediation_error = $${idx++}`); params.push(input.remediation_error ?? null); }

    if (sets.length === 0) return findAlertById(pool, tenantId, id);

    params.push(id);

    const { rows } = await client.query<AlertRow>(
      `UPDATE alerts SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ? rowToAlert(rows[0]) : null;
  });
}

export async function findActiveAlertByRuleAndAgent(
  pool: pg.Pool,
  tenantId: string,
  ruleId: string,
  agentId: string,
): Promise<Alert | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRow>(
      `SELECT * FROM alerts WHERE rule_id = $1 AND agent_id = $2 AND status = 'active' LIMIT 1`,
      [ruleId, agentId],
    );
    return rows[0] ? rowToAlert(rows[0]) : null;
  });
}

export async function listAlertsByIncidentId(
  pool: pg.Pool,
  tenantId: string,
  incidentId: string,
): Promise<Alert[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRow>(
      'SELECT * FROM alerts WHERE incident_id = $1 ORDER BY fired_at ASC',
      [incidentId],
    );
    return rows.map(rowToAlert);
  });
}

export async function listAlertsForCorrelation(
  pool: pg.Pool,
  tenantId: string,
  since: Date,
): Promise<Alert[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRow>(
      `SELECT * FROM alerts\n       WHERE tenant_id = $1\n         AND status IN ('active', 'acknowledged')\n         AND fired_at >= $2\n       ORDER BY fired_at ASC`,
      [tenantId, since],
    );
    return rows.map(rowToAlert);
  });
}

export async function updateAlertsIncidentId(
  pool: pg.Pool,
  tenantId: string,
  incidentId: string,
  alertIds: string[],
): Promise<void> {
  if (alertIds.length === 0) return;
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      'UPDATE alerts SET incident_id = $1 WHERE id = ANY($2::uuid[])',
      [incidentId, alertIds],
    );
  });
}
