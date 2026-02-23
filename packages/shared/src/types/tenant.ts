export interface TenantLimits {
  max_agents: number;
  retention_days: number;
  command_timeout_ms: number;
  ai_quota_monthly: number;
  storage_mb: number;
  max_api_requests_per_minute: number;
  max_service_bus_messages_per_minute: number;
  max_heartbeats_per_minute: number;
  max_metric_batches_per_minute: number;
  max_command_results_per_minute: number;
}

export interface TenantSettings {
  limits: TenantLimits;
  approval_policy: string;
  alert_defaults: {
    cpu_threshold: number;
    memory_threshold: number;
    disk_threshold: number;
  };
  incident_correlation_window_minutes: number;
}

export interface Tenant {
  id: string;
  name: string;
  settings: TenantSettings;
  disabled_at: string | null;
  created_at: string;
  updated_at: string;
}

export const DEFAULT_TENANT_LIMITS: TenantLimits = {
  max_agents: 10,
  retention_days: 7,
  command_timeout_ms: 300000,
  ai_quota_monthly: 50,
  storage_mb: 1024,
  max_api_requests_per_minute: 1000,
  max_service_bus_messages_per_minute: 5000,
  max_heartbeats_per_minute: 3,
  max_metric_batches_per_minute: 10,
  max_command_results_per_minute: 20,
};
