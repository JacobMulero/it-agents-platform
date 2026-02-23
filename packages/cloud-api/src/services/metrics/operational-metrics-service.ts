import type pg from 'pg';
import type {
  OperationalGroupBy,
  OperationalMetricsSummary,
  OperationalMetricsTrendPoint,
} from '@it-agents/shared';
import {
  fetchMttrStats,
  fetchResolutionCounts,
  fetchTotals,
  fetchMttrTrend,
  fetchAgentBreakdown,
  fetchAlertTypeBreakdown,
  fetchRunbookBreakdown,
  fetchExportRows,
} from '../../repositories/operational-metrics-repository.js';
import { listAgentIdsByGroupName } from '../../repositories/group-repository.js';

const PERIOD_MAP: Record<string, { days: number; bucket: 'day' | 'week' | 'month' }> = {
  '7d': { days: 7, bucket: 'day' },
  '30d': { days: 30, bucket: 'week' },
  '90d': { days: 90, bucket: 'month' },
};

function calculatePercent(value: number, total: number): number {
  if (total <= 0) return 0;
  return (value / total) * 100;
}

function toIso(date: Date): string {
  return date.toISOString();
}

export interface OperationalMetricsServiceDeps {
  pool: pg.Pool;
}

export interface OperationalMetricsParams {
  tenantId: string;
  period: '7d' | '30d' | '90d';
  groupBy: OperationalGroupBy;
  group?: string;
}

export async function getOperationalMetricsSummary(
  deps: OperationalMetricsServiceDeps,
  params: OperationalMetricsParams,
): Promise<OperationalMetricsSummary> {
  const periodConfig = PERIOD_MAP[params.period];
  const now = new Date();
  const from = new Date(now.getTime() - periodConfig.days * 24 * 60 * 60 * 1000);
  const agentIds = params.group
    ? await listAgentIdsByGroupName(deps.pool, params.tenantId, params.group)
    : undefined;

  const [mttrStats, resolutionCounts, totals, trendRows] = await Promise.all([
    fetchMttrStats(deps.pool, params.tenantId, from, now, agentIds),
    fetchResolutionCounts(deps.pool, params.tenantId, from, now, agentIds),
    fetchTotals(deps.pool, params.tenantId, from, now, agentIds),
    fetchMttrTrend(deps.pool, params.tenantId, from, now, periodConfig.bucket, agentIds),
  ]);

  const previousFrom = new Date(from.getTime() - periodConfig.days * 24 * 60 * 60 * 1000);
  const previousTo = from;
  const previousMttr = await fetchMttrStats(deps.pool, params.tenantId, previousFrom, previousTo, agentIds);

  const currentAvg = mttrStats.avg_ms;
  const previousAvg = previousMttr.avg_ms;
  const deltaPct = (currentAvg !== null && previousAvg !== null && previousAvg > 0)
    ? ((currentAvg - previousAvg) / previousAvg) * 100
    : null;

  let breakdownRows: OperationalMetricsSummary['breakdown']['rows'] = [];

  if (params.groupBy === 'agent') {
    const rows = await fetchAgentBreakdown(deps.pool, params.tenantId, from, now, agentIds);
    breakdownRows = rows.map((row) => ({
      group: 'agent',
      agent_id: row.agent_id,
      agent_name: row.agent_name,
      alert_count: row.alert_count,
      mttr_avg_ms: row.mttr_avg_ms,
    }));
  } else if (params.groupBy === 'alert_type') {
    const rows = await fetchAlertTypeBreakdown(deps.pool, params.tenantId, from, now, agentIds);
    breakdownRows = rows.map((row) => ({
      group: 'alert_type',
      alert_type: row.alert_type,
      alert_count: row.alert_count,
      mttr_avg_ms: row.mttr_avg_ms,
    }));
  } else if (params.groupBy === 'runbook') {
    const rows = await fetchRunbookBreakdown(deps.pool, params.tenantId, from, now, agentIds);
    breakdownRows = rows.map((row) => ({
      group: 'runbook',
      runbook_id: row.runbook_id,
      runbook_name: row.runbook_name,
      executions: row.executions,
      success_rate: calculatePercent(row.success_count, row.executions),
      avg_duration_ms: row.avg_duration_ms,
    }));
  }

  const trendPoints: OperationalMetricsTrendPoint[] = trendRows.map((row) => ({
    timestamp: new Date(row.bucket).toISOString(),
    value: row.avg_ms,
  }));

  return {
    period: params.period,
    range: { from: toIso(from), to: toIso(now) },
    totals,
    mttr: {
      avg_ms: mttrStats.avg_ms,
      p50_ms: mttrStats.p50_ms,
      p90_ms: mttrStats.p90_ms,
      p95_ms: mttrStats.p95_ms,
    },
    resolution: {
      self_healing_pct: calculatePercent(resolutionCounts.self_healing, resolutionCounts.total_resolved),
      manual_pct: calculatePercent(resolutionCounts.manual, resolutionCounts.total_resolved),
      escalated_pct: calculatePercent(resolutionCounts.escalated, resolutionCounts.total_resolved),
    },
    comparison: {
      previous_avg_ms: previousAvg,
      delta_pct: deltaPct,
    },
    trends: {
      mttr: trendPoints,
    },
    breakdown: {
      group_by: params.groupBy,
      rows: breakdownRows,
    },
  };
}

function escapeCsv(value: string): string {
  if (value.includes(',') || value.includes('"') || value.includes('\n')) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function exportOperationalMetricsCsv(
  deps: OperationalMetricsServiceDeps,
  params: { tenantId: string; period: '7d' | '30d' | '90d' },
): Promise<string> {
  const periodConfig = PERIOD_MAP[params.period];
  const now = new Date();
  const from = new Date(now.getTime() - periodConfig.days * 24 * 60 * 60 * 1000);

  const rows = await fetchExportRows(deps.pool, params.tenantId, from, now, undefined);

  const headers = [
    'alert_id',
    'agent_id',
    'rule_id',
    'alert_type',
    'status',
    'severity',
    'fired_at',
    'resolved_at',
    'resolved_by',
    'incident_id',
    'mttr_ms',
    'runbook_execution_id',
    'runbook_id',
    'runbook_name',
    'runbook_status',
    'runbook_started_at',
    'runbook_completed_at',
    'runbook_duration_ms',
  ];

  const lines = [headers.join(',')];

  for (const row of rows) {
    const values = [
      row.alert_id,
      row.agent_id,
      row.rule_id,
      row.alert_type ?? '',
      row.status,
      row.severity,
      row.fired_at,
      row.resolved_at ?? '',
      row.resolved_by ?? '',
      row.incident_id ?? '',
      row.mttr_ms?.toString() ?? '',
      row.runbook_execution_id ?? '',
      row.runbook_id ?? '',
      row.runbook_name ?? '',
      row.runbook_status ?? '',
      row.runbook_started_at ?? '',
      row.runbook_completed_at ?? '',
      row.runbook_duration_ms?.toString() ?? '',
    ].map((value) => escapeCsv(String(value)));

    lines.push(values.join(','));
  }

  return lines.join('\n');
}

export function isValidOperationalPeriod(value: string): value is '7d' | '30d' | '90d' {
  return value in PERIOD_MAP;
}
