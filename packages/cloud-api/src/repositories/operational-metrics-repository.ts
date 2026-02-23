import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';

export interface MttrStatsRow {
  avg_ms: number | null;
  p50_ms: number | null;
  p90_ms: number | null;
  p95_ms: number | null;
}

export interface ResolutionCountsRow {
  total_resolved: number;
  self_healing: number;
  manual: number;
  escalated: number;
}

export interface TotalsRow {
  alerts: number;
  incidents: number;
  runbook_executions: number;
}

export interface TrendRow {
  bucket: string;
  avg_ms: number | null;
}

export interface AgentBreakdownRow {
  agent_id: string;
  agent_name: string;
  alert_count: number;
  mttr_avg_ms: number | null;
}

export interface AlertTypeBreakdownRow {
  alert_type: string;
  alert_count: number;
  mttr_avg_ms: number | null;
}

export interface RunbookBreakdownRow {
  runbook_id: string;
  runbook_name: string;
  executions: number;
  success_count: number;
  avg_duration_ms: number | null;
}

export interface ExportRow {
  alert_id: string;
  agent_id: string;
  rule_id: string;
  alert_type: string | null;
  status: string;
  severity: string;
  fired_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  incident_id: string | null;
  mttr_ms: number | null;
  runbook_execution_id: string | null;
  runbook_id: string | null;
  runbook_name: string | null;
  runbook_status: string | null;
  runbook_started_at: string | null;
  runbook_completed_at: string | null;
  runbook_duration_ms: number | null;
}

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

function toInt(value: unknown): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.trunc(num) : 0;
}

export async function fetchMttrStats(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<MttrStatsRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<MttrStatsRow>(
      `SELECT
         AVG(EXTRACT(EPOCH FROM (resolved_at - fired_at)) * 1000) AS avg_ms,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (resolved_at - fired_at)) * 1000) AS p50_ms,
         percentile_cont(0.9) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (resolved_at - fired_at)) * 1000) AS p90_ms,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY EXTRACT(EPOCH FROM (resolved_at - fired_at)) * 1000) AS p95_ms
       FROM alerts al
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND resolved_at IS NOT NULL
         AND status != 'suppressed'
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    const row = rows[0] ?? { avg_ms: null, p50_ms: null, p90_ms: null, p95_ms: null };
    return {
      avg_ms: toNumber(row.avg_ms),
      p50_ms: toNumber(row.p50_ms),
      p90_ms: toNumber(row.p90_ms),
      p95_ms: toNumber(row.p95_ms),
    };
  });
}

export async function fetchResolutionCounts(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<ResolutionCountsRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ResolutionCountsRow>(
      `SELECT
         COUNT(*) AS total_resolved,
         COUNT(*) FILTER (WHERE resolved_by = 'self-healing') AS self_healing,
         COUNT(*) FILTER (WHERE resolved_by = 'manual') AS manual,
         COUNT(*) FILTER (WHERE incident_id IS NOT NULL) AS escalated
       FROM alerts al
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND resolved_at IS NOT NULL
         AND status != 'suppressed'
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    const row = rows[0] ?? { total_resolved: 0, self_healing: 0, manual: 0, escalated: 0 };
    return {
      total_resolved: toInt(row.total_resolved),
      self_healing: toInt(row.self_healing),
      manual: toInt(row.manual),
      escalated: toInt(row.escalated),
    };
  });
}

export async function fetchTotals(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<TotalsRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const alerts = await client.query<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM alerts al
       WHERE al.tenant_id = $1 AND al.fired_at >= $2 AND al.fired_at <= $3 AND al.status != 'suppressed'
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    const incidents = await client.query<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM incidents
       WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3
         AND ($4::uuid[] IS NULL OR agent_ids && $4::uuid[])`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    const runbookExecutions = await client.query<{ count: number }>(
      `SELECT COUNT(*) AS count
       FROM runbook_executions re
       WHERE re.tenant_id = $1 AND re.started_at >= $2 AND re.started_at <= $3
         AND ($4::uuid[] IS NULL OR re.agent_id = ANY($4::uuid[]))`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );

    return {
      alerts: toInt(alerts.rows[0]?.count ?? 0),
      incidents: toInt(incidents.rows[0]?.count ?? 0),
      runbook_executions: toInt(runbookExecutions.rows[0]?.count ?? 0),
    };
  });
}

export async function fetchMttrTrend(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  bucket: 'day' | 'week' | 'month',
  agentIds?: string[],
): Promise<TrendRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<TrendRow>(
      `SELECT
         date_trunc($4, fired_at) AS bucket,
         AVG(EXTRACT(EPOCH FROM (resolved_at - fired_at)) * 1000) AS avg_ms
       FROM alerts al
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND resolved_at IS NOT NULL
         AND status != 'suppressed'
         AND ($5::uuid[] IS NULL OR al.agent_id = ANY($5::uuid[]))
       GROUP BY bucket
       ORDER BY bucket ASC`,
      [tenantId, from.toISOString(), to.toISOString(), bucket, agentIds ?? null],
    );
    return rows.map((row) => ({
      bucket: row.bucket,
      avg_ms: toNumber(row.avg_ms),
    }));
  });
}

export async function fetchAgentBreakdown(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<AgentBreakdownRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AgentBreakdownRow>(
      `SELECT
         a.id AS agent_id,
         a.name AS agent_name,
         COUNT(al.id) AS alert_count,
         AVG(EXTRACT(EPOCH FROM (al.resolved_at - al.fired_at)) * 1000) AS mttr_avg_ms
       FROM alerts al
       JOIN agents a ON a.id = al.agent_id
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND al.resolved_at IS NOT NULL
         AND al.status != 'suppressed'
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))
       GROUP BY a.id, a.name
       ORDER BY alert_count DESC`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    return rows.map((row) => ({
      agent_id: row.agent_id,
      agent_name: row.agent_name,
      alert_count: toInt(row.alert_count),
      mttr_avg_ms: toNumber(row.mttr_avg_ms),
    }));
  });
}

export async function fetchAlertTypeBreakdown(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<AlertTypeBreakdownRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<AlertTypeBreakdownRow>(
      `SELECT
         ar.type AS alert_type,
         COUNT(al.id) AS alert_count,
         AVG(EXTRACT(EPOCH FROM (al.resolved_at - al.fired_at)) * 1000) AS mttr_avg_ms
       FROM alerts al
       JOIN alert_rules ar ON ar.id = al.rule_id
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND al.resolved_at IS NOT NULL
         AND al.status != 'suppressed'
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))
       GROUP BY ar.type
       ORDER BY alert_count DESC`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    return rows.map((row) => ({
      alert_type: row.alert_type,
      alert_count: toInt(row.alert_count),
      mttr_avg_ms: toNumber(row.mttr_avg_ms),
    }));
  });
}

export async function fetchRunbookBreakdown(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<RunbookBreakdownRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<RunbookBreakdownRow>(
      `SELECT
         r.id AS runbook_id,
         r.name AS runbook_name,
         COUNT(e.id) AS executions,
         COUNT(e.id) FILTER (WHERE e.status = 'completed') AS success_count,
         AVG(EXTRACT(EPOCH FROM (e.completed_at - e.started_at)) * 1000) FILTER (WHERE e.completed_at IS NOT NULL) AS avg_duration_ms
       FROM runbook_executions e
       JOIN runbooks r ON r.id = e.runbook_id
       WHERE e.tenant_id = $1
         AND e.started_at >= $2 AND e.started_at <= $3
         AND ($4::uuid[] IS NULL OR e.agent_id = ANY($4::uuid[]))
       GROUP BY r.id, r.name
       ORDER BY executions DESC`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    return rows.map((row) => ({
      runbook_id: row.runbook_id,
      runbook_name: row.runbook_name,
      executions: toInt(row.executions),
      success_count: toInt(row.success_count),
      avg_duration_ms: toNumber(row.avg_duration_ms),
    }));
  });
}

export async function fetchExportRows(
  pool: pg.Pool,
  tenantId: string,
  from: Date,
  to: Date,
  agentIds?: string[],
): Promise<ExportRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ExportRow>(
      `SELECT
         al.id AS alert_id,
         al.agent_id,
         al.rule_id,
         ar.type AS alert_type,
         al.status,
         al.severity,
         al.fired_at,
         al.resolved_at,
         al.resolved_by,
         al.incident_id,
         EXTRACT(EPOCH FROM (al.resolved_at - al.fired_at)) * 1000 AS mttr_ms,
         re.id AS runbook_execution_id,
         re.runbook_id,
         rb.name AS runbook_name,
         re.status AS runbook_status,
         re.started_at AS runbook_started_at,
         re.completed_at AS runbook_completed_at,
         EXTRACT(EPOCH FROM (re.completed_at - re.started_at)) * 1000 AS runbook_duration_ms
       FROM alerts al
       LEFT JOIN alert_rules ar ON ar.id = al.rule_id
       LEFT JOIN runbook_executions re ON re.trigger_id = al.id
       LEFT JOIN runbooks rb ON rb.id = re.runbook_id
       WHERE al.tenant_id = $1
         AND al.fired_at >= $2 AND al.fired_at <= $3
         AND ($4::uuid[] IS NULL OR al.agent_id = ANY($4::uuid[]))
       ORDER BY al.fired_at DESC`,
      [tenantId, from.toISOString(), to.toISOString(), agentIds ?? null],
    );
    return rows.map((row) => ({
      ...row,
      mttr_ms: toNumber(row.mttr_ms),
      runbook_duration_ms: toNumber(row.runbook_duration_ms),
    }));
  });
}
