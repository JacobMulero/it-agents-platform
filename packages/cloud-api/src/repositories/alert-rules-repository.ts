import type pg from 'pg';
import type {
  AlertRule,
  AlertSeverity,
  AlertRuleType,
  AlertCondition,
  CreateAlertRuleInput,
  RemediationPolicy,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface AlertRuleRow {
  id: string;
  tenant_id: string;
  agent_id: string | null;
  name: string;
  description: string | null;
  metric_name: string;
  type: AlertRuleType;
  condition: AlertCondition;
  duration_seconds: number;
  severity: AlertSeverity;
  enabled: boolean;
  auto_analyze: boolean;
  analysis_prompt: string | null;
  last_analysis_at: string | null;
  remediation_runbook_id: string | null;
  remediation_policy: RemediationPolicy;
  remediation_cooldown_minutes: number;
  remediation_failure_count: number;
  remediation_disabled_at: string | null;
  created_at: string;
  updated_at: string;
}

function rowToAlertRule(row: AlertRuleRow): AlertRule {
  return {
    id: row.id,
    tenant_id: row.tenant_id,
    agent_id: row.agent_id,
    name: row.name,
    description: row.description ?? undefined,
    metric_name: row.metric_name,
    type: row.type,
    condition: row.condition,
    duration_seconds: row.duration_seconds,
    severity: row.severity,
    enabled: row.enabled,
    auto_analyze: row.auto_analyze,
    analysis_prompt: row.analysis_prompt,
    last_analysis_at: row.last_analysis_at ? new Date(row.last_analysis_at).toISOString() : null,
    remediation_runbook_id: row.remediation_runbook_id,
    remediation_policy: row.remediation_policy ?? 'notify-only',
    remediation_cooldown_minutes: row.remediation_cooldown_minutes ?? 30,
    remediation_failure_count: row.remediation_failure_count ?? 0,
    remediation_disabled_at: row.remediation_disabled_at ? new Date(row.remediation_disabled_at).toISOString() : null,
    created_at: new Date(row.created_at).toISOString(),
    updated_at: new Date(row.updated_at).toISOString(),
  };
}

export async function insertAlertRule(
  pool: pg.Pool,
  tenantId: string,
  input: CreateAlertRuleInput,
): Promise<AlertRule> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRuleRow>(
      `INSERT INTO alert_rules
         (tenant_id, agent_id, name, description, metric_name, type, condition,
          duration_seconds, severity, enabled, auto_analyze, analysis_prompt,
          remediation_runbook_id, remediation_policy, remediation_cooldown_minutes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       RETURNING *`,
      [
        tenantId,
        input.agent_id ?? null,
        input.name,
        input.description ?? null,
        input.metric_name,
        input.type,
        JSON.stringify(input.condition),
        input.duration_seconds,
        input.severity,
        input.enabled ?? true,
        input.auto_analyze ?? false,
        input.analysis_prompt ?? null,
        input.remediation_runbook_id ?? null,
        input.remediation_policy ?? 'notify-only',
        input.remediation_cooldown_minutes ?? 30,
      ],
    );
    return rowToAlertRule(rows[0]);
  });
}

export async function findAlertRuleById(
  pool: pg.Pool,
  tenantId: string,
  id: string,
): Promise<AlertRule | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertRuleRow>(
      `SELECT * FROM alert_rules WHERE id = $1`,
      [id],
    );
    return rows[0] ? rowToAlertRule(rows[0]) : null;
  });
}

export async function listAlertRules(
  pool: pg.Pool,
  tenantId: string,
  opts: { enabled?: boolean } = {},
): Promise<AlertRule[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions: string[] = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    let idx = 2;

    if (opts.enabled !== undefined) {
      conditions.push(`enabled = $${idx++}`);
      params.push(opts.enabled);
    }

    const { rows } = await client.query<AlertRuleRow>(
      `SELECT * FROM alert_rules WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC`,
      params,
    );
    return rows.map(rowToAlertRule);
  });
}

export interface UpdateAlertRuleInput {
  name?: string;
  description?: string;
  enabled?: boolean;
  severity?: AlertSeverity;
  auto_analyze?: boolean;
  analysis_prompt?: string | null;
  last_analysis_at?: string | null;
  remediation_runbook_id?: string | null;
  remediation_policy?: RemediationPolicy;
  remediation_cooldown_minutes?: number;
  remediation_failure_count?: number;
  remediation_disabled_at?: string | null;
}

export async function updateAlertRule(
  pool: pg.Pool,
  tenantId: string,
  id: string,
  input: UpdateAlertRuleInput,
): Promise<AlertRule | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const sets: string[] = ['updated_at = NOW()'];
    const params: unknown[] = [];
    let idx = 1;

    if (input.name !== undefined) { sets.push(`name = $${idx++}`); params.push(input.name); }
    if (input.description !== undefined) { sets.push(`description = $${idx++}`); params.push(input.description); }
    if (input.enabled !== undefined) { sets.push(`enabled = $${idx++}`); params.push(input.enabled); }
    if (input.severity !== undefined) { sets.push(`severity = $${idx++}`); params.push(input.severity); }
    if (input.auto_analyze !== undefined) { sets.push(`auto_analyze = $${idx++}`); params.push(input.auto_analyze); }
    if ('analysis_prompt' in input) { sets.push(`analysis_prompt = $${idx++}`); params.push(input.analysis_prompt ?? null); }
    if ('last_analysis_at' in input) { sets.push(`last_analysis_at = $${idx++}`); params.push(input.last_analysis_at ? new Date(input.last_analysis_at) : null); }
    if ('remediation_runbook_id' in input) { sets.push(`remediation_runbook_id = $${idx++}`); params.push(input.remediation_runbook_id ?? null); }
    if (input.remediation_policy !== undefined) { sets.push(`remediation_policy = $${idx++}`); params.push(input.remediation_policy); }
    if (input.remediation_cooldown_minutes !== undefined) { sets.push(`remediation_cooldown_minutes = $${idx++}`); params.push(input.remediation_cooldown_minutes); }
    if (input.remediation_failure_count !== undefined) { sets.push(`remediation_failure_count = $${idx++}`); params.push(input.remediation_failure_count); }
    if ('remediation_disabled_at' in input) { sets.push(`remediation_disabled_at = $${idx++}`); params.push(input.remediation_disabled_at ? new Date(input.remediation_disabled_at) : null); }

    params.push(id); // WHERE id = $N

    const { rows } = await client.query<AlertRuleRow>(
      `UPDATE alert_rules SET ${sets.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ? rowToAlertRule(rows[0]) : null;
  });
}

export async function deleteAlertRule(
  pool: pg.Pool,
  tenantId: string,
  id: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      `DELETE FROM alert_rules WHERE id = $1`,
      [id],
    );
    return (rowCount ?? 0) > 0;
  });
}
