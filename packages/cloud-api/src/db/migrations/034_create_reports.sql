-- Migration 034: Report schedules and history

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'report_frequency') THEN
    CREATE TYPE report_frequency AS ENUM ('weekly', 'monthly');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'report_section') THEN
    CREATE TYPE report_section AS ENUM (
      'health_summary',
      'top_alerts',
      'mttr_trends',
      'ai_actions',
      'inventory_changes',
      'vulnerabilities',
      'approval_summary'
    );
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS report_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  frequency report_frequency NOT NULL,
  recipients TEXT[] NOT NULL,
  sections report_section[] NOT NULL,
  day_of_week SMALLINT,
  day_of_month SMALLINT,
  active BOOLEAN NOT NULL DEFAULT true,
  last_generated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (day_of_week IS NULL OR (day_of_week >= 0 AND day_of_week <= 6)),
  CHECK (day_of_month IS NULL OR (day_of_month >= 1 AND day_of_month <= 31))
);

ALTER TABLE report_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_schedules FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'report_schedules' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON report_schedules
      USING (tenant_id = current_setting('app.tenant_id')::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_report_schedules_tenant_active
  ON report_schedules (tenant_id, active, frequency);

CREATE TABLE IF NOT EXISTS report_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  schedule_id UUID REFERENCES report_schedules(id) ON DELETE SET NULL,
  frequency report_frequency,
  recipients TEXT[] NOT NULL,
  sections report_section[] NOT NULL,
  period_start TIMESTAMPTZ NOT NULL,
  period_end TIMESTAMPTZ NOT NULL,
  generated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  html_content TEXT NOT NULL,
  pdf_base64 TEXT NOT NULL,
  pdf_url TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE report_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE report_history FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'report_history' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON report_history
      USING (tenant_id = current_setting('app.tenant_id')::uuid)
      WITH CHECK (tenant_id = current_setting('app.tenant_id')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_report_history_tenant_generated
  ON report_history (tenant_id, generated_at DESC);

CREATE INDEX IF NOT EXISTS idx_report_history_tenant_expires
  ON report_history (tenant_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_report_history_schedule
  ON report_history (schedule_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON report_schedules TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON report_history TO app_user;
