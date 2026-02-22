import type pg from 'pg';
import type { ComplianceReport, ComplianceReportSummary } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

const DEFAULT_RETENTION_DAYS = 365;

function normalizeRetentionDays(value: unknown): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_RETENTION_DAYS;
  if (parsed < DEFAULT_RETENTION_DAYS) return DEFAULT_RETENTION_DAYS;
  return Math.floor(parsed);
}

export async function getAuditLogRetentionDays(pool: pg.Pool, tenantId: string): Promise<number> {
  const { rows } = await pool.query<{ settings: Record<string, unknown> | null }>(
    'SELECT settings FROM tenants WHERE id = $1',
    [tenantId],
  );
  const settings = rows[0]?.settings ?? null;
  const value = settings && typeof settings === 'object'
    ? (settings as Record<string, unknown>)['audit_log_retention_days']
    : undefined;
  return normalizeRetentionDays(value);
}

export function normalizeRetentionDaysForSettings(value: unknown): number {
  return normalizeRetentionDays(value);
}

export async function buildComplianceReport(
  pool: pg.Pool,
  tenantId: string,
  period: 'monthly',
): Promise<ComplianceReport> {
  const now = new Date();
  const from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const summary = await withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{
      incidents_total: number;
      incidents_resolved: number;
      avg_response_time_ms: number | null;
      ai_actions_total: number;
      config_changes_total: number;
    }>(
      `SELECT
         COUNT(*) FILTER (WHERE action = 'alert_fired')::int AS incidents_total,
         COUNT(*) FILTER (WHERE action = 'alert_resolved')::int AS incidents_resolved,
         AVG(NULLIF(details->>'response_time_ms', '')::numeric) FILTER (WHERE action = 'alert_resolved') AS avg_response_time_ms,
         COUNT(*) FILTER (WHERE action IN ('self_healing_executed', 'runbook_executed', 'diagnostic_requested'))::int AS ai_actions_total,
         COUNT(*) FILTER (WHERE action = 'config_changed')::int AS config_changes_total
       FROM audit_log
       WHERE timestamp >= $1 AND timestamp <= $2`,
      [from.toISOString(), now.toISOString()],
    );

    const row = rows[0];
    return {
      incidents_total: row?.incidents_total ?? 0,
      incidents_resolved: row?.incidents_resolved ?? 0,
      avg_response_time_ms: row?.avg_response_time_ms ?? null,
      ai_actions_total: row?.ai_actions_total ?? 0,
      config_changes_total: row?.config_changes_total ?? 0,
    } satisfies ComplianceReportSummary;
  });

  const report = [
    '# Informe de Compliance (Mensual)',
    `Periodo: ${from.toISOString()} - ${now.toISOString()}`,
    '',
    '## Resumen de incidentes',
    `- Incidentes detectados: ${summary.incidents_total}`,
    `- Incidentes resueltos: ${summary.incidents_resolved}`,
    '',
    '## Tiempos de respuesta',
    `- Tiempo medio de respuesta: ${summary.avg_response_time_ms ?? 'N/A'} ms`,
    '',
    '## Acciones IA',
    `- Acciones IA ejecutadas: ${summary.ai_actions_total}`,
    '',
    '## Cambios de configuracion',
    `- Cambios de configuracion: ${summary.config_changes_total}`,
  ].join('\n');

  return {
    period,
    range: { from: from.toISOString(), to: now.toISOString() },
    summary,
    report,
  };
}
