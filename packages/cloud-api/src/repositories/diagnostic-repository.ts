import type pg from 'pg';
import type { DiagnosticReport } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface DiagnosticRecord {
  id: string;
  tenant_id: string;
  agent_id: string;
  alert_id: string | null;
  trigger: string;
  status: string;
  ai_response: DiagnosticReport | null;
  recommendation_result: Array<Record<string, unknown>>;
  created_at: string;
  completed_at: string | null;
  actions: DiagnosticActionRow[];
}

export interface DiagnosticActionRow {
  id: string;
  order: number;
  description: string;
  command: string | null;
  risk_level: string;
  expected_outcome: string | null;
  status: string;
  modified_command: string | null;
  execution_status: string;
  effectiveness: string | null;
  command_id: string | null;
}

export interface DiagnosticHistoryEntry {
  id: string;
  trigger: string;
  status: string;
  confidence: number | null;
  created_at: string;
}

export async function createDiagnostic(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  alertId?: string,
): Promise<{ id: string; status: string }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const trigger = alertId ? 'alert' : 'manual';
    const res = await client.query<{ id: string; status: string }>(
      `INSERT INTO diagnostics (tenant_id, agent_id, alert_id, trigger, status)
       VALUES ($1, $2, $3, $4, 'analyzing')
       RETURNING id, status`,
      [tenantId, agentId, alertId ?? null, trigger],
    );
    return res.rows[0];
  });
}

export async function updateDiagnosticStatus(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  status: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE diagnostics SET status = $1,
       completed_at = CASE WHEN $1 = ANY(ARRAY['completed','failed','timeout']::diagnostic_status[]) THEN NOW() ELSE completed_at END
       WHERE id = $2`,
      [status, diagnosticId],
    );
  });
}

export async function saveDiagnosticResult(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  report: DiagnosticReport,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE diagnostics SET status = 'completed', ai_response = $1, completed_at = NOW() WHERE id = $2`,
      [JSON.stringify(report), diagnosticId],
    );

    const { rows } = await client.query<{ alert_id: string | null; trigger: string }>(
      'SELECT alert_id, trigger FROM diagnostics WHERE id = $1',
      [diagnosticId],
    );
    const alertId = rows[0]?.alert_id ?? null;
    const trigger = rows[0]?.trigger ?? null;

    await client.query(
      `INSERT INTO ai_decision_log
         (tenant_id, agent_id, decision_type, prompt_sent, response_received, context, decision_made, model_used, duration_ms)
       VALUES ($1, $2, 'diagnostic', $3, $4, $5, $6, $7, $8)`,
      [
        tenantId,
        report.agent_id ?? null,
        report.prompt_used,
        JSON.stringify(report),
        JSON.stringify({ diagnostic_id: diagnosticId, alert_id: alertId, trigger }),
        report.summary,
        report.model_used ?? null,
        report.duration_ms ?? null,
      ],
    );
  });
}

export async function saveActions(
  pool: pg.Pool,
  diagnosticId: string,
  tenantId: string,
  recommendations: DiagnosticReport['recommendations'],
): Promise<void> {
  if (recommendations.length === 0) return;
  await withTenantContext(pool, tenantId, async (client) => {
    for (let i = 0; i < recommendations.length; i++) {
      const r = recommendations[i];
      const riskLevel = r.requires_approval
        ? 'high'
        : r.priority === 'immediate'
          ? 'critical'
          : r.priority;
      await client.query(
        `INSERT INTO diagnostic_actions (diagnostic_id, tenant_id, "order", description, command, risk_level, expected_outcome)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [diagnosticId, tenantId, i, r.action, r.command ?? null, riskLevel, r.rationale],
      );
    }
  });
}

export async function hasActiveDiagnostic(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const res = await client.query<{ count: string }>(
      `SELECT COUNT(*) as count FROM diagnostics WHERE agent_id = $1 AND status = 'analyzing'`,
      [agentId],
    );
    return parseInt(res.rows[0].count, 10) > 0;
  });
}

export async function getDiagnostic(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
): Promise<DiagnosticRecord | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const res = await client.query<Omit<DiagnosticRecord, 'actions'>>(
      `SELECT id, tenant_id, agent_id, alert_id, trigger, status, ai_response, recommendation_result, created_at, completed_at
       FROM diagnostics WHERE id = $1`,
      [diagnosticId],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    const diag = res.rows[0];
    const actionsRes = await client.query<DiagnosticActionRow>(
      `SELECT id, "order", description, command, risk_level, expected_outcome, status, modified_command,
              execution_status, effectiveness, command_id
       FROM diagnostic_actions WHERE diagnostic_id = $1 ORDER BY "order"`,
      [diagnosticId],
    );
    return { ...diag, actions: actionsRes.rows };
  });
}

export async function listDiagnosticsForAgent(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
): Promise<DiagnosticHistoryEntry[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const res = await client.query<DiagnosticHistoryEntry>(
      `SELECT id, trigger, status, created_at, NULL::float AS confidence
       FROM diagnostics
       WHERE agent_id = $1
       ORDER BY created_at DESC
       LIMIT 50`,
      [agentId],
    );
    return res.rows;
  });
}

export async function updateActionStatus(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  actionIdx: string,
  status: string,
  modifiedCommand?: string,
): Promise<DiagnosticActionRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const res = await client.query<DiagnosticActionRow>(
      `UPDATE diagnostic_actions
       SET status = $1, modified_command = COALESCE($2, modified_command), decided_at = NOW()
       WHERE diagnostic_id = $3 AND "order" = $4
       RETURNING id, "order", description, command, risk_level, expected_outcome, status, modified_command,
                 execution_status, effectiveness, command_id`,
      [status, modifiedCommand ?? null, diagnosticId, parseInt(actionIdx, 10)],
    );
    return res.rows[0] ?? null;
  });
}

export async function getDiagnosticAction(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  actionIndex: number,
): Promise<DiagnosticActionRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const res = await client.query<DiagnosticActionRow>(
      `SELECT id, "order", description, command, risk_level, expected_outcome, status, modified_command,
              execution_status, effectiveness, command_id
       FROM diagnostic_actions
       WHERE diagnostic_id = $1 AND "order" = $2`,
      [diagnosticId, actionIndex],
    );
    return res.rows[0] ?? null;
  });
}

export async function updateActionExecution(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  actionIndex: number,
  status: 'pending' | 'executing' | 'completed' | 'failed',
  commandId?: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE diagnostic_actions
       SET execution_status = $1,
           command_id = COALESCE($2, command_id),
           executed_at = CASE WHEN $1 = ANY(ARRAY['completed','failed']::diagnostic_action_execution_status[]) THEN NOW() ELSE executed_at END
       WHERE diagnostic_id = $3 AND "order" = $4`,
      [status, commandId ?? null, diagnosticId, actionIndex],
    );
  });
}

export async function updateActionEffectiveness(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  actionIndex: number,
  effectiveness: 'resolved' | 'no_change' | 'worsened',
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE diagnostic_actions
       SET effectiveness = $1
       WHERE diagnostic_id = $2 AND "order" = $3`,
      [effectiveness, diagnosticId, actionIndex],
    );
  });
}

export async function appendRecommendationResult(
  pool: pg.Pool,
  tenantId: string,
  diagnosticId: string,
  entry: Record<string, unknown>,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE diagnostics
       SET recommendation_result = COALESCE(recommendation_result, '[]'::jsonb) || $1::jsonb
       WHERE id = $2`,
      [JSON.stringify([entry]), diagnosticId],
    );
  });
}
