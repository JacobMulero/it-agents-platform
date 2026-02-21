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
       completed_at = CASE WHEN $1 IN ('completed','failed','timeout') THEN NOW() ELSE completed_at END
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
      `SELECT id, tenant_id, agent_id, alert_id, trigger, status, ai_response, created_at, completed_at
       FROM diagnostics WHERE id = $1`,
      [diagnosticId],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    const diag = res.rows[0];
    const actionsRes = await client.query<DiagnosticActionRow>(
      `SELECT id, "order", description, command, risk_level, expected_outcome, status, modified_command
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
       RETURNING id, "order", description, command, risk_level, expected_outcome, status, modified_command`,
      [status, modifiedCommand ?? null, diagnosticId, parseInt(actionIdx, 10)],
    );
    return res.rows[0] ?? null;
  });
}
