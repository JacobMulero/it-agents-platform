-- Agents table with RLS
CREATE TABLE IF NOT EXISTS agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  name VARCHAR(255) NOT NULL,
  hostname VARCHAR(255),
  fingerprint VARCHAR(512) NOT NULL,
  os_info JSONB,
  version VARCHAR(50),
  status agent_status NOT NULL DEFAULT 'pending',
  api_key_hash VARCHAR(255),
  last_heartbeat_at TIMESTAMPTZ,
  ip_address INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE agents FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agents' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON agents
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_agents_tenant_id ON agents(tenant_id);
CREATE INDEX IF NOT EXISTS idx_agents_status ON agents(status);
CREATE INDEX IF NOT EXISTS idx_agents_fingerprint ON agents(fingerprint);

-- Grant permissions to app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON agents TO app_user;
