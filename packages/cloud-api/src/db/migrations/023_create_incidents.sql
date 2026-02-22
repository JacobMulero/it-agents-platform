-- Migration 023: Create incidents table and link alerts

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'incident_status') THEN
    CREATE TYPE incident_status AS ENUM ('active', 'resolved', 'acknowledged');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS incidents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  severity alert_severity NOT NULL,
  status incident_status NOT NULL DEFAULT 'active',
  alert_ids UUID[] NOT NULL DEFAULT '{}',
  agent_ids UUID[] NOT NULL DEFAULT '{}',
  correlation_reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- Enable RLS
ALTER TABLE incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidents FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'incidents' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON incidents
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_incidents_tenant_status ON incidents (tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_incidents_tenant_severity ON incidents (tenant_id, severity);
CREATE INDEX IF NOT EXISTS idx_incidents_tenant_created ON incidents (tenant_id, created_at DESC);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON incidents TO app_user;

-- Link alerts to incidents
ALTER TABLE alerts ADD COLUMN IF NOT EXISTS incident_id UUID REFERENCES incidents(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_alerts_incident_id ON alerts (incident_id);
