export interface TenantLimits {
  max_agents: number;
  retention_days: number;
  command_timeout_ms: number;
  ai_quota_monthly: number;
  storage_mb: number;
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
};
