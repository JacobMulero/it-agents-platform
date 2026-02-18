-- Migration 013: Create alerts table with RLS
-- Alerts are fired instances of alert_rules

CREATE TYPE alert_status AS ENUM ('active', 'resolved', 'acknowledged', 'suppressed');

CREATE TABLE IF NOT EXISTS alerts (
  id                  UUID          NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tenant_id           UUID          NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id            UUID          NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  rule_id             UUID          NOT NULL REFERENCES alert_rules(id) ON DELETE CASCADE,
  status              alert_status  NOT NULL DEFAULT 'active',
  severity            alert_severity NOT NULL DEFAULT 'warning',
  metric_name         TEXT          NOT NULL,
  metric_value        DOUBLE PRECISION,
  threshold_value     DOUBLE PRECISION,
  message             TEXT          NOT NULL DEFAULT '',
  ai_analysis         TEXT,
  analyzed_at         TIMESTAMPTZ,
  analysis_command_id UUID,
  flap_count          INTEGER       NOT NULL DEFAULT 0,
  fired_at            TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
  resolved_at         TIMESTAMPTZ,
  acknowledged_at     TIMESTAMPTZ,
  acknowledged_by     TEXT,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE alerts FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'alerts' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON alerts
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indexes
CREATE INDEX IF NOT EXISTS idx_alerts_tenant_status
  ON alerts (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_alerts_tenant_rule
  ON alerts (tenant_id, rule_id);

CREATE INDEX IF NOT EXISTS idx_alerts_tenant_agent_fired
  ON alerts (tenant_id, agent_id, fired_at DESC);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON alerts TO app_user;
