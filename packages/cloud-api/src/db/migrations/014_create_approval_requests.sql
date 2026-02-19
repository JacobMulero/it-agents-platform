-- Migration 014: Create approval_requests table with RLS
-- Supports human-in-the-loop workflow for agent actions

-- Enum types for approval system
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'approval_status') THEN
    CREATE TYPE approval_status AS ENUM ('pending', 'approved', 'rejected', 'expired');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'risk_level') THEN
    CREATE TYPE risk_level AS ENUM ('low', 'medium', 'high', 'critical');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS approval_requests (
  id                UUID          NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_id          UUID          NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  tenant_id         UUID          NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  action            TEXT          NOT NULL,
  context           JSONB         NOT NULL DEFAULT '{}',
  risk_level        risk_level    NOT NULL DEFAULT 'medium',
  status            approval_status NOT NULL DEFAULT 'pending',
  timeout_at        TIMESTAMPTZ   NOT NULL,
  decided_by        UUID          REFERENCES users(id),
  decided_at        TIMESTAMPTZ,
  decision_comment  TEXT,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE approval_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_requests FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'approval_requests' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON approval_requests
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_approval_requests_tenant_status
  ON approval_requests (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_approval_requests_agent
  ON approval_requests (agent_id);

CREATE INDEX IF NOT EXISTS idx_approval_requests_pending_timeout
  ON approval_requests (timeout_at) WHERE status = 'pending';

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON approval_requests TO app_user;
