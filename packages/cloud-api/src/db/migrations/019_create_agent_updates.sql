-- HIST-045: Agent updates tracking
CREATE TYPE update_status AS ENUM (
  'notified',
  'downloading',
  'downloaded',
  'download_failed',
  'applying',
  'success',
  'rollback',
  'failed'
);

CREATE TABLE agent_updates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  status update_status NOT NULL DEFAULT 'notified',
  download_url TEXT NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_agent_updates_agent ON agent_updates(agent_id);
CREATE INDEX idx_agent_updates_tenant ON agent_updates(tenant_id);

ALTER TABLE agent_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_updates FORCE ROW LEVEL SECURITY;

CREATE POLICY agent_updates_tenant_isolation ON agent_updates
  USING (tenant_id = current_setting('app.current_tenant_id')::uuid);
