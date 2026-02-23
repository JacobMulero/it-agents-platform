export type NotificationDigestFrequency = 'daily' | 'weekly';

export type NotificationPreferenceKey =
  | 'alert_critical'
  | 'alert_warning'
  | 'approval_pending'
  | 'agent_offline'
  | 'diagnostic_completed'
  | 'self_healing_executed';

export interface NotificationPreferences {
  id?: string;
  tenant_id: string;
  user_id: string;
  alert_critical: boolean;
  alert_warning: boolean;
  approval_pending: boolean;
  agent_offline: boolean;
  diagnostic_completed: boolean;
  self_healing_executed: boolean;
  push_enabled: boolean;
  digest_enabled: boolean;
  digest_frequency: NotificationDigestFrequency;
  created_at: string;
  updated_at: string;
}

export interface NotificationPreferencesUpdate {
  alert_critical?: boolean;
  alert_warning?: boolean;
  approval_pending?: boolean;
  agent_offline?: boolean;
  diagnostic_completed?: boolean;
  self_healing_executed?: boolean;
  push_enabled?: boolean;
  digest_enabled?: boolean;
  digest_frequency?: NotificationDigestFrequency;
}

export type NotificationLogStatus = 'sent' | 'failed' | 'throttled';
export type EmailProviderType = 'smtp' | 'azure';

export interface NotificationLogEntry {
  id: string;
  tenant_id: string;
  user_id: string;
  event_type: string;
  status: NotificationLogStatus;
  subject: string;
  body_html: string;
  provider_type: EmailProviderType;
  attempts: number;
  error_message?: string | null;
  created_at: string;
  sent_at?: string | null;
  digest_batch_at?: string | null;
  digest_sent_at?: string | null;
}

export interface NotificationLogFilters {
  status?: NotificationLogStatus;
  limit?: number;
  offset?: number;
}

export interface NotificationDigestSummary {
  alerts_active: number;
  approvals_pending: number;
  agents_offline: number;
  ai_actions: {
    total: number;
    by_type: Record<string, number>;
  };
}

export interface NotificationDigest {
  period: NotificationDigestFrequency;
  range: { from: string; to: string };
  summary: NotificationDigestSummary;
}

export interface PushSubscriptionKeys {
  p256dh: string;
  auth: string;
}

export interface PushSubscriptionPayload {
  endpoint: string;
  expirationTime?: number | null;
  keys: PushSubscriptionKeys;
}

export interface PushSubscriptionRecord {
  id: string;
  tenant_id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  created_at: string;
  updated_at: string;
}
