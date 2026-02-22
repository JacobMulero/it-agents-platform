import type { AlertSeverity } from './alert.js';

export type IncidentStatus = 'active' | 'resolved' | 'acknowledged';

export interface Incident {
  id: string;
  tenant_id: string;
  title: string;
  severity: AlertSeverity;
  status: IncidentStatus;
  alert_ids: string[];
  agent_ids: string[];
  correlation_reason: string;
  created_at: string;
  resolved_at: string | null;
}
