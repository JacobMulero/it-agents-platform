-- Migration 027: Create audit_log table for compliance reporting

-- Actor type enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'audit_actor_type') THEN
    CREATE TYPE audit_actor_type AS ENUM ('user', 'agent', 'system');
  END IF;
END
$$;

-- Action enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'audit_action') THEN
    CREATE TYPE audit_action AS ENUM (
      'user_login',
      'user_logout',
      'command_sent',
      'command_executed',
      'approval_requested',
      'approval_decided',
      'alert_fired',
      'alert_resolved',
      'diagnostic_requested',
      'self_healing_executed',
      'config_changed',
      'agent_registered',
      'agent_deleted',
      'runbook_executed',
      'user_created',
      'user_deleted',
      'role_changed'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_type audit_actor_type NOT NULL,
  actor_id UUID,
  action audit_action NOT NULL,
  resource_type VARCHAR(80) NOT NULL,
  resource_id UUID,
  details JSONB NOT NULL DEFAULT '{}',
  ip_address INET,
  user_agent TEXT
  -- append-only: no updated_at
);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_log FORCE ROW LEVEL SECURITY;

-- INSERT policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_insert_policy'
  ) THEN
    CREATE POLICY audit_log_insert_policy ON audit_log
      FOR INSERT
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- SELECT policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_select_policy'
  ) THEN
    CREATE POLICY audit_log_select_policy ON audit_log
      FOR SELECT
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- DELETE policy for retention job (requires app.audit_cleanup=true)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'audit_log' AND policyname = 'audit_log_cleanup_policy'
  ) THEN
    CREATE POLICY audit_log_cleanup_policy ON audit_log
      FOR DELETE
      USING (
        tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
        AND NULLIF(current_setting('app.audit_cleanup', true), '') = 'true'
      );
  END IF;
END
$$;

-- Prevent UPDATE/DELETE unless retention cleanup flag is set
CREATE OR REPLACE FUNCTION prevent_audit_log_mutations()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' AND NULLIF(current_setting('app.audit_cleanup', true), '') = 'true' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_log is append-only';
END;
$$ LANGUAGE plpgsql;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_trigger WHERE tgname = 'audit_log_no_mutations'
  ) THEN
    CREATE TRIGGER audit_log_no_mutations
      BEFORE UPDATE OR DELETE ON audit_log
      FOR EACH ROW
      EXECUTE FUNCTION prevent_audit_log_mutations();
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_timestamp ON audit_log (tenant_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_actor ON audit_log (tenant_id, actor_id);
CREATE INDEX IF NOT EXISTS idx_audit_log_tenant_action ON audit_log (tenant_id, action);

-- Grant permissions
GRANT SELECT, INSERT, DELETE ON audit_log TO app_user;
