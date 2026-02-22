-- Migration 024: Self-healing fields, logs, and metrics

-- Remediation policy enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'remediation_policy') THEN
    CREATE TYPE remediation_policy AS ENUM ('auto-execute', 'require-approval', 'notify-only');
  END IF;
END
$$;

-- Remediation status enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'remediation_status') THEN
    CREATE TYPE remediation_status AS ENUM ('pending', 'running', 'succeeded', 'failed', 'skipped');
  END IF;
END
$$;

-- Alert resolution source enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'alert_resolved_by') THEN
    CREATE TYPE alert_resolved_by AS ENUM ('self-healing', 'manual', 'system');
  END IF;
END
$$;

-- Self-healing decision enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'self_healing_decision') THEN
    CREATE TYPE self_healing_decision AS ENUM ('executed', 'approval_requested', 'notify_only', 'skipped', 'failed');
  END IF;
END
$$;

-- Extend alert_rules with remediation metadata
ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS remediation_runbook_id UUID REFERENCES runbooks(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS remediation_policy remediation_policy NOT NULL DEFAULT 'notify-only',
  ADD COLUMN IF NOT EXISTS remediation_cooldown_minutes INTEGER NOT NULL DEFAULT 30;

-- Extend alerts with remediation tracking
ALTER TABLE alerts
  ADD COLUMN IF NOT EXISTS remediation_status remediation_status,
  ADD COLUMN IF NOT EXISTS remediation_error TEXT,
  ADD COLUMN IF NOT EXISTS resolved_by alert_resolved_by;

-- Self-healing execution metrics (for cooldown and effectiveness)
CREATE TABLE IF NOT EXISTS self_healing_metrics (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  alert_id UUID REFERENCES alerts(id) ON DELETE SET NULL,
  runbook_execution_id UUID REFERENCES runbook_executions(id) ON DELETE SET NULL,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved BOOLEAN NOT NULL DEFAULT false,
  resolution_time_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE self_healing_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE self_healing_metrics FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'self_healing_metrics' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON self_healing_metrics
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_self_healing_metrics_rule_agent
  ON self_healing_metrics (rule_id, agent_id, executed_at DESC);

CREATE INDEX IF NOT EXISTS idx_self_healing_metrics_tenant
  ON self_healing_metrics (tenant_id, executed_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON self_healing_metrics TO app_user;

-- Self-healing decision logs
CREATE TABLE IF NOT EXISTS self_healing_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  alert_id UUID NOT NULL REFERENCES alerts(id) ON DELETE CASCADE,
  rule_id UUID NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  decision self_healing_decision NOT NULL,
  reason TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE self_healing_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE self_healing_logs FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'self_healing_logs' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON self_healing_logs
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_self_healing_logs_tenant_created
  ON self_healing_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_self_healing_logs_alert
  ON self_healing_logs (alert_id);

GRANT SELECT, INSERT ON self_healing_logs TO app_user;
