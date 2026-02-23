export type ChatChannel = 'slack' | 'teams' | 'both' | 'none';

export type ChatEventType =
  | 'alert.critical'
  | 'approval.requested'
  | 'agent.offline'
  | 'incident.created';

export interface ChatEventChannelOverride {
  channel_mode?: ChatChannel;
  slack_channel?: string | null;
  teams_channel?: string | null;
}

export type ChatEventChannelOverrides = Partial<Record<ChatEventType, ChatEventChannelOverride>>;

export interface ChatIntegrationConfig {
  tenant_id: string;
  slack_webhook_url: string | null;
  slack_channel: string | null;
  slack_app_token: string | null;
  teams_webhook_url: string | null;
  teams_channel: string | null;
  channel_mode: ChatChannel;
  event_channels: ChatEventChannelOverrides;
  created_at: string;
  updated_at: string;
}

export interface ChatIntegrationConfigInput {
  slack_webhook_url?: string | null;
  slack_channel?: string | null;
  slack_app_token?: string | null;
  teams_webhook_url?: string | null;
  teams_channel?: string | null;
  channel_mode?: ChatChannel;
  event_channels?: ChatEventChannelOverrides;
}

export interface ChatNotificationInput {
  tenantId: string;
  event_type: ChatEventType;
  title: string;
  detail: string;
  severity?: 'critical' | 'high' | 'medium' | 'low' | 'info';
  action_url: string;
  approval_id?: string;
}
