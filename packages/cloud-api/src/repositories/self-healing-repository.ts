import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';

export interface SelfHealingLogRow {
  id: string;
  tenant_id: string;
  alert_id: string;
  rule_id: string;
  agent_id: string;
  decision: string;
  reason: string;
  details: Record<string, unknown>;
  created_at: string;
}

export interface CreateSelfHealingLogInput {
  alert_id: string;
  rule_id: string;
  agent_id: string;
  decision: string;
  reason: string;
  details?: Record<string, unknown>;
}

export async function insertSelfHealingLog(
  pool: pg.Pool,
  tenantId: string,
  input: CreateSelfHealingLogInput,
): Promise<SelfHealingLogRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<SelfHealingLogRow>(
      `INSERT INTO self_healing_logs
         (tenant_id, alert_id, rule_id, agent_id, decision, reason, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        tenantId,
        input.alert_id,
        input.rule_id,
        input.agent_id,
        input.decision,
        input.reason,
        JSON.stringify(input.details ?? {}),
      ],
    );
    return rows[0];
  });
}

export interface SelfHealingMetricRow {
  id: string;
  tenant_id: string;
  rule_id: string;
  agent_id: string;
  alert_id: string | null;
  runbook_execution_id: string | null;
  executed_at: string;
  resolved: boolean;
  resolution_time_ms: number | null;
  created_at: string;
}

export interface CreateSelfHealingMetricInput {
  rule_id: string;
  agent_id: string;
  alert_id?: string | null;
  runbook_execution_id?: string | null;
  executed_at?: string;
  resolved?: boolean;
  resolution_time_ms?: number | null;
}

export async function insertSelfHealingMetric(
  pool: pg.Pool,
  tenantId: string,
  input: CreateSelfHealingMetricInput,
): Promise<SelfHealingMetricRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<SelfHealingMetricRow>(
      `INSERT INTO self_healing_metrics
         (tenant_id, rule_id, agent_id, alert_id, runbook_execution_id, executed_at, resolved, resolution_time_ms)
       VALUES ($1, $2, $3, $4, $5, COALESCE($6, NOW()), $7, $8)
       RETURNING *`,
      [
        tenantId,
        input.rule_id,
        input.agent_id,
        input.alert_id ?? null,
        input.runbook_execution_id ?? null,
        input.executed_at ? new Date(input.executed_at) : null,
        input.resolved ?? false,
        input.resolution_time_ms ?? null,
      ],
    );
    return rows[0];
  });
}

export async function findLatestSelfHealingExecution(
  pool: pg.Pool,
  tenantId: string,
  ruleId: string,
  agentId: string,
): Promise<Date | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ executed_at: string }>(
      `SELECT executed_at
       FROM self_healing_metrics
       WHERE rule_id = $1 AND agent_id = $2
       ORDER BY executed_at DESC
       LIMIT 1`,
      [ruleId, agentId],
    );
    if (!rows[0]) return null;
    return new Date(rows[0].executed_at);
  });
}

export interface EscalationResult {
  count: number;
  disabled: boolean;
}

/**
 * Increment the consecutive remediation failure counter for an alert rule.
 * If the counter reaches the threshold (default 3), auto-disable remediation
 * by setting the policy to 'notify-only' and recording the disabled timestamp.
 */
export async function incrementRemediationFailure(
  pool: pg.Pool,
  tenantId: string,
  ruleId: string,
  threshold = 3,
): Promise<EscalationResult> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ remediation_failure_count: number }>(
      `UPDATE alert_rules
       SET remediation_failure_count = remediation_failure_count + 1,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING remediation_failure_count`,
      [ruleId, tenantId],
    );
    const count = rows[0]?.remediation_failure_count ?? 0;

    if (count >= threshold) {
      await client.query(
        `UPDATE alert_rules
         SET remediation_policy = 'notify-only',
             remediation_disabled_at = NOW(),
             updated_at = NOW()
         WHERE id = $1 AND tenant_id = $2`,
        [ruleId, tenantId],
      );
      return { count, disabled: true };
    }

    return { count, disabled: false };
  });
}

/**
 * Reset the consecutive remediation failure counter (called on successful execution).
 */
export async function resetRemediationFailureCount(
  pool: pg.Pool,
  tenantId: string,
  ruleId: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE alert_rules
       SET remediation_failure_count = 0,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [ruleId, tenantId],
    );
  });
}

export async function markSelfHealingResolved(
  pool: pg.Pool,
  tenantId: string,
  alertId: string,
  resolutionTimeMs: number | null,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE self_healing_metrics
       SET resolved = true, resolution_time_ms = $1
       WHERE alert_id = $2`,
      [resolutionTimeMs, alertId],
    );
  });
}
