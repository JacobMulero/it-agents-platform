-- Migration 038: Rate limiting, tenant limits, and usage tracking

CREATE TABLE IF NOT EXISTS tenant_limits (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  max_agents INTEGER NOT NULL DEFAULT 10,
  retention_days INTEGER NOT NULL DEFAULT 7,
  command_timeout_ms INTEGER NOT NULL DEFAULT 300000,
  ai_quota_monthly INTEGER NOT NULL DEFAULT 50,
  storage_mb INTEGER NOT NULL DEFAULT 1024,
  max_api_requests_per_minute INTEGER NOT NULL DEFAULT 1000,
  max_service_bus_messages_per_minute INTEGER NOT NULL DEFAULT 5000,
  max_heartbeats_per_minute INTEGER NOT NULL DEFAULT 3,
  max_metric_batches_per_minute INTEGER NOT NULL DEFAULT 10,
  max_command_results_per_minute INTEGER NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tenant_limits ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_limits FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tenant_limits' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON tenant_limits
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_tenant_limits_tenant ON tenant_limits (tenant_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_limits TO app_user;

-- Backfill defaults for existing tenants (tiered by max_agents)
INSERT INTO tenant_limits (
  tenant_id,
  max_agents,
  retention_days,
  command_timeout_ms,
  ai_quota_monthly,
  storage_mb,
  max_api_requests_per_minute,
  max_service_bus_messages_per_minute,
  max_heartbeats_per_minute,
  max_metric_batches_per_minute,
  max_command_results_per_minute
)
SELECT
  id,
  max_agents,
  7,
  300000,
  50,
  1024,
  CASE
    WHEN max_agents <= 10 THEN 1000
    WHEN max_agents <= 50 THEN 2000
    ELSE 5000
  END,
  CASE
    WHEN max_agents <= 10 THEN 5000
    WHEN max_agents <= 50 THEN 10000
    ELSE 20000
  END,
  CASE
    WHEN max_agents <= 10 THEN 3
    WHEN max_agents <= 50 THEN 6
    ELSE 10
  END,
  CASE
    WHEN max_agents <= 10 THEN 10
    WHEN max_agents <= 50 THEN 20
    ELSE 40
  END,
  CASE
    WHEN max_agents <= 10 THEN 20
    WHEN max_agents <= 50 THEN 40
    ELSE 80
  END
FROM tenants
ON CONFLICT (tenant_id) DO NOTHING;

CREATE TABLE IF NOT EXISTS rate_limit_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE rate_limit_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_events FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'rate_limit_events' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON rate_limit_events
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_rate_limit_events_tenant_key_time
  ON rate_limit_events (tenant_id, key, occurred_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit_events TO app_user;

CREATE TABLE IF NOT EXISTS rate_limit_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  threshold_pct INTEGER NOT NULL DEFAULT 80,
  triggered_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE rate_limit_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE rate_limit_alerts FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'rate_limit_alerts' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON rate_limit_alerts
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_rate_limit_alerts_tenant_key_time
  ON rate_limit_alerts (tenant_id, key, triggered_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON rate_limit_alerts TO app_user;

CREATE TABLE IF NOT EXISTS tenant_storage_usage (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  storage_mb_used INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tenant_storage_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_storage_usage FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tenant_storage_usage' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON tenant_storage_usage
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_tenant_storage_usage_updated
  ON tenant_storage_usage (tenant_id, updated_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_storage_usage TO app_user;
