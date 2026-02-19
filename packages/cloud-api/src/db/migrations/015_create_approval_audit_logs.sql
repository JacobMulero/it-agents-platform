-- Audit trail for approval requests (append-only)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'audit_event_type') THEN
    CREATE TYPE audit_event_type AS ENUM ('request_created', 'decision_made', 'request_expired');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS approval_audit_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  approval_request_id UUID NOT NULL REFERENCES approval_requests(id) ON DELETE CASCADE,
  event_type audit_event_type NOT NULL,
  actor_id UUID REFERENCES users(id),
  actor_email VARCHAR(255),
  actor_display_name VARCHAR(255),
  snapshot JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  -- No updated_at: records are immutable
);

-- Enable RLS
ALTER TABLE approval_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE approval_audit_logs FORCE ROW LEVEL SECURITY;

-- INSERT-only policy (no UPDATE, no DELETE policies = denied by default with FORCE RLS)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'approval_audit_logs' AND policyname = 'audit_insert_policy'
  ) THEN
    CREATE POLICY audit_insert_policy ON approval_audit_logs
      FOR INSERT
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'approval_audit_logs' AND policyname = 'audit_select_policy'
  ) THEN
    CREATE POLICY audit_select_policy ON approval_audit_logs
      FOR SELECT
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created
  ON approval_audit_logs(tenant_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_logs_approval_request
  ON approval_audit_logs(approval_request_id);

-- Grant permissions to app_user
GRANT SELECT, INSERT ON approval_audit_logs TO app_user;
