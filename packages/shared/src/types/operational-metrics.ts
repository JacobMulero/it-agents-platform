export type OperationalPeriod = '7d' | '30d' | '90d';

export type OperationalGroupBy = 'agent' | 'alert_type' | 'runbook';

export interface OperationalMetricsTrendPoint {
  timestamp: string;
  value: number | null;
}

export interface OperationalMetricsSummary {
  period: OperationalPeriod;
  range: { from: string; to: string };
  totals: { alerts: number; incidents: number; runbook_executions: number };
  mttr: { avg_ms: number | null; p50_ms: number | null; p90_ms: number | null; p95_ms: number | null };
  resolution: { self_healing_pct: number; manual_pct: number; escalated_pct: number };
  comparison: { previous_avg_ms: number | null; delta_pct: number | null };
  trends: { mttr: OperationalMetricsTrendPoint[] };
  breakdown: OperationalMetricsBreakdown;
}

export interface OperationalAgentBreakdownRow {
  group: 'agent';
  agent_id: string;
  agent_name: string;
  alert_count: number;
  mttr_avg_ms: number | null;
}

export interface OperationalAlertTypeBreakdownRow {
  group: 'alert_type';
  alert_type: string;
  alert_count: number;
  mttr_avg_ms: number | null;
}

export interface OperationalRunbookBreakdownRow {
  group: 'runbook';
  runbook_id: string;
  runbook_name: string;
  executions: number;
  success_rate: number;
  avg_duration_ms: number | null;
}

export type OperationalBreakdownRow =
  | OperationalAgentBreakdownRow
  | OperationalAlertTypeBreakdownRow
  | OperationalRunbookBreakdownRow;

export interface OperationalMetricsBreakdown {
  group_by: OperationalGroupBy;
  rows: OperationalBreakdownRow[];
}
