-- Migration 012: Create alert_rules table with RLS
-- Alert rules define conditions that trigger alerts

CREATE TYPE alert_severity AS ENUM ('info', 'warning', 'critical');
CREATE TYPE alert_rule_type AS ENUM ('threshold', 'absence', 'change');

CREATE TABLE IF NOT EXISTS alert_rules (
  id               UUID          NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id        UUID          NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id         UUID          REFERENCES agents(id) ON DELETE CASCADE,
  name             TEXT          NOT NULL,
  description      TEXT,
  metric_name      TEXT          NOT NULL,
  type             alert_rule_type NOT NULL,
  condition        JSONB         NOT NULL DEFAULT '{}',
  duration_seconds INTEGER       NOT NULL DEFAULT 60,
  severity         alert_severity NOT NULL DEFAULT 'warning',
  enabled          BOOLEAN       NOT NULL DEFAULT true,
  auto_analyze     BOOLEAN       NOT NULL DEFAULT false,
  analysis_prompt  TEXT,
  last_analysis_at TIMESTAMPTZ,
  created_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE alert_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE alert_rules FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'alert_rules' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON alert_rules
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_alert_rules_tenant_enabled
  ON alert_rules (tenant_id, enabled);

CREATE INDEX IF NOT EXISTS idx_alert_rules_tenant_metric
  ON alert_rules (tenant_id, metric_name);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON alert_rules TO app_user;
