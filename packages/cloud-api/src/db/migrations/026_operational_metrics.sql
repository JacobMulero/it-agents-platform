-- Migration 026: Indexes for operational metrics queries

CREATE INDEX IF NOT EXISTS idx_alerts_tenant_resolved_at
  ON alerts (tenant_id, resolved_at DESC);

CREATE INDEX IF NOT EXISTS idx_alerts_tenant_fired_at
  ON alerts (tenant_id, fired_at DESC);

CREATE INDEX IF NOT EXISTS idx_runbook_exec_tenant_started
  ON runbook_executions (tenant_id, started_at DESC);
