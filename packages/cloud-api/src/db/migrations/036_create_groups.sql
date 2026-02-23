-- Migration 036: Agent groups with policy overrides

CREATE TABLE IF NOT EXISTS groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  tags TEXT[] NOT NULL DEFAULT '{}',
  approval_policy_override JSONB,
  alert_threshold_overrides JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE groups FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'groups' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON groups
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_groups_tenant_name ON groups (tenant_id, name);
CREATE INDEX IF NOT EXISTS idx_groups_tenant_created ON groups (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_groups_tags ON groups USING GIN (tags);

CREATE TABLE IF NOT EXISTS agent_groups (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  group_id UUID NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (agent_id, group_id)
);

ALTER TABLE agent_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_groups FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_groups' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON agent_groups
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_agent_groups_tenant_agent ON agent_groups (tenant_id, agent_id);
CREATE INDEX IF NOT EXISTS idx_agent_groups_tenant_group ON agent_groups (tenant_id, group_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON groups TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON agent_groups TO app_user;
