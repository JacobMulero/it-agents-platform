-- Migration 030: Service dependencies graph

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'dependency_discovery_method') THEN
    CREATE TYPE dependency_discovery_method AS ENUM ('auto', 'manual');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS service_dependencies (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  source_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  target_agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  service_name TEXT NOT NULL,
  port INTEGER NOT NULL DEFAULT 0,
  discovery_method dependency_discovery_method NOT NULL DEFAULT 'auto',
  last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_at TIMESTAMPTZ,
  CHECK (port >= 0 AND port <= 65535)
);

ALTER TABLE service_dependencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_dependencies FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'service_dependencies' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON service_dependencies
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_service_dependencies_unique
  ON service_dependencies (tenant_id, source_agent_id, target_agent_id, service_name, port, discovery_method);

CREATE INDEX IF NOT EXISTS idx_service_dependencies_source
  ON service_dependencies (tenant_id, source_agent_id, active);

CREATE INDEX IF NOT EXISTS idx_service_dependencies_target
  ON service_dependencies (tenant_id, target_agent_id, active);

CREATE INDEX IF NOT EXISTS idx_service_dependencies_last_seen
  ON service_dependencies (tenant_id, last_seen DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON service_dependencies TO app_user;
