-- Migration 041: Track consecutive remediation failures for escalation
-- After 3 consecutive failures, remediation is auto-disabled.

ALTER TABLE alert_rules
  ADD COLUMN IF NOT EXISTS remediation_failure_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS remediation_disabled_at TIMESTAMPTZ;

-- Index for quick lookup of rules with failures
CREATE INDEX IF NOT EXISTS idx_alert_rules_remediation_failure
  ON alert_rules (tenant_id, remediation_failure_count)
  WHERE remediation_failure_count > 0;
