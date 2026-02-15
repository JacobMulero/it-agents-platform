-- Command status enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'command_status') THEN
    CREATE TYPE command_status AS ENUM ('pending', 'sent', 'running', 'success', 'failure', 'timeout', 'expired', 'cancelled');
  END IF;
END
$$;

-- Commands table
CREATE TABLE IF NOT EXISTS commands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  command TEXT NOT NULL,
  status command_status NOT NULL DEFAULT 'pending',
  idempotency_key VARCHAR(255),
  timeout_seconds INT NOT NULL DEFAULT 300,
  ttl_seconds INT NOT NULL DEFAULT 3600,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '1 hour'),
  output TEXT,
  exit_code INT,
  error_message TEXT,
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_commands_tenant_idempotency UNIQUE (tenant_id, idempotency_key)
);

-- Enable RLS
ALTER TABLE commands ENABLE ROW LEVEL SECURITY;
ALTER TABLE commands FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'commands' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON commands
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_commands_agent_status ON commands(agent_id, status);
CREATE INDEX IF NOT EXISTS idx_commands_tenant_idempotency ON commands(tenant_id, idempotency_key);
CREATE INDEX IF NOT EXISTS idx_commands_expiry ON commands(expires_at) WHERE status = 'pending';

-- Grant permissions to app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON commands TO app_user;
