-- Migration 031: AI decision log for governance and traceability

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ai_decision_type') THEN
    CREATE TYPE ai_decision_type AS ENUM (
      'diagnostic',
      'alert_analysis',
      'self_healing',
      'metric_collection'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS ai_decision_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decision_type ai_decision_type NOT NULL,
  prompt_sent TEXT NOT NULL,
  response_received TEXT,
  context JSONB NOT NULL DEFAULT '{}',
  decision_made TEXT,
  action_result TEXT,
  model_used TEXT,
  confidence_level NUMERIC,
  tokens_used INTEGER,
  duration_ms INTEGER,
  feedback_correct BOOLEAN,
  feedback_comment TEXT,
  feedback_at TIMESTAMPTZ
);

ALTER TABLE ai_decision_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_decision_log FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'ai_decision_log' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON ai_decision_log
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_ai_decision_log_tenant_timestamp
  ON ai_decision_log (tenant_id, timestamp DESC);

CREATE INDEX IF NOT EXISTS idx_ai_decision_log_tenant_type
  ON ai_decision_log (tenant_id, decision_type);

CREATE INDEX IF NOT EXISTS idx_ai_decision_log_tenant_agent
  ON ai_decision_log (tenant_id, agent_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON ai_decision_log TO app_user;
