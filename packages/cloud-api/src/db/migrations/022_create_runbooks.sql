-- Migration 022: Create runbooks and runbook_executions tables with RLS

-- Runbook trigger enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'runbook_trigger') THEN
    CREATE TYPE runbook_trigger AS ENUM ('manual', 'alert', 'cron');
  END IF;
END
$$;

-- Runbook execution status enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'runbook_execution_status') THEN
    CREATE TYPE runbook_execution_status AS ENUM ('running', 'completed', 'failed', 'paused', 'cancelled');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS runbooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name VARCHAR(120) NOT NULL,
  description TEXT,
  steps JSONB NOT NULL DEFAULT '[]',
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE runbooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE runbooks FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'runbooks' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON runbooks
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_runbooks_tenant_enabled ON runbooks (tenant_id, enabled);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON runbooks TO app_user;

CREATE TABLE IF NOT EXISTS runbook_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  runbook_id UUID NOT NULL REFERENCES runbooks(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  trigger runbook_trigger NOT NULL,
  trigger_id UUID,
  status runbook_execution_status NOT NULL DEFAULT 'running',
  current_step INTEGER NOT NULL DEFAULT 0,
  step_results JSONB NOT NULL DEFAULT '[]',
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);

-- Enable RLS
ALTER TABLE runbook_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE runbook_executions FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'runbook_executions' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON runbook_executions
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_runbook_exec_runbook_status ON runbook_executions (runbook_id, status);
CREATE INDEX IF NOT EXISTS idx_runbook_exec_agent_status ON runbook_executions (agent_id, status);
CREATE INDEX IF NOT EXISTS idx_runbook_exec_started ON runbook_executions (started_at DESC);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON runbook_executions TO app_user;
