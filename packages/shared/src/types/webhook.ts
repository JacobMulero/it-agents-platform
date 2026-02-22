export type WebhookEventType =
  | 'alert.fired'
  | 'alert.resolved'
  | 'incident.created'
  | 'incident.resolved'
  | 'approval.requested'
  | 'approval.decided'
  | 'agent.online'
  | 'agent.offline'
  | 'command.completed'
  | 'diagnostic.completed'
  | 'self_healing.executed'
  | 'runbook.completed'
  | 'webhook.test';

export interface WebhookPayload {
  event_type: WebhookEventType;
  timestamp: string;
  tenant_id: string;
  data: Record<string, unknown>;
}

export interface WebhookConfig {
  id: string;
  tenant_id: string;
  url: string;
  secret: string;
  events: WebhookEventType[];
  enabled: boolean;
  description: string | null;
  headers: Record<string, string> | null;
  agent_id: string | null;
  severity: number | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookConfigInput {
  url: string;
  secret: string;
  events: WebhookEventType[];
  enabled?: boolean;
  description?: string | null;
  headers?: Record<string, string> | null;
  agent_id?: string | null;
  severity?: number | null;
}

export interface WebhookDeliveryLog {
  id: string;
  tenant_id: string;
  webhook_id: string;
  event_type: WebhookEventType;
  status_code: number | null;
  response_time_ms: number | null;
  success: boolean;
  request_payload: WebhookPayload;
  response_body: string | null;
  created_at: string;
}
