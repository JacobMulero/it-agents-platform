-- Agent configurations table with RLS
CREATE TABLE IF NOT EXISTS agent_configurations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  agent_id UUID NOT NULL REFERENCES agents(id) UNIQUE,
  heartbeat_interval_ms INTEGER NOT NULL DEFAULT 30000,
  enabled_collectors JSONB DEFAULT '["cpu","memory","disk","network"]',
  custom_settings JSONB DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE agent_configurations ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_configurations FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_configurations' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON agent_configurations
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_agent_configs_tenant_id ON agent_configurations(tenant_id);

-- Grant permissions to app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON agent_configurations TO app_user;
