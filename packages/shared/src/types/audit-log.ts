export type AuditActorType = 'user' | 'agent' | 'system';

export type AuditAction =
  | 'user_login'
  | 'user_logout'
  | 'command_sent'
  | 'command_executed'
  | 'approval_requested'
  | 'approval_decided'
  | 'alert_fired'
  | 'alert_resolved'
  | 'diagnostic_requested'
  | 'self_healing_executed'
  | 'config_changed'
  | 'agent_registered'
  | 'agent_deleted'
  | 'runbook_executed'
  | 'user_created'
  | 'user_deleted'
  | 'role_changed';

export interface AuditLogEntry {
  id: string;
  tenant_id: string;
  timestamp: string;
  actor_type: AuditActorType;
  actor_id: string | null;
  action: AuditAction;
  resource_type: string;
  resource_id: string | null;
  details: Record<string, unknown>;
  ip_address: string | null;
  user_agent: string | null;
}

export interface AuditLogFilters {
  actor_id?: string;
  action?: AuditAction;
  resource_type?: string;
  from?: string;
  to?: string;
  limit?: number;
  offset?: number;
}

export interface ComplianceReportSummary {
  incidents_total: number;
  incidents_resolved: number;
  avg_response_time_ms: number | null;
  ai_actions_total: number;
  config_changes_total: number;
}

export interface ComplianceReport {
  period: 'monthly';
  range: { from: string; to: string };
  summary: ComplianceReportSummary;
  report: string;
}
