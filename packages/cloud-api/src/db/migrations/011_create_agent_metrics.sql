-- Migration 011: Create agent_metrics table with range partitioning and RLS
-- Partitioned by collected_at (weekly partitions)

-- Main partitioned table
CREATE TABLE IF NOT EXISTS agent_metrics (
  id           BIGINT GENERATED ALWAYS AS IDENTITY,
  tenant_id    UUID          NOT NULL,
  agent_id     UUID          NOT NULL,
  metric_name  TEXT          NOT NULL,
  metric_value DOUBLE PRECISION NOT NULL,
  metric_unit  TEXT          NOT NULL DEFAULT '',
  source       TEXT          NOT NULL DEFAULT 'native',
  tags         JSONB         NOT NULL DEFAULT '{}',
  anomalies    TEXT[]        NOT NULL DEFAULT '{}',
  collected_at TIMESTAMPTZ   NOT NULL,
  received_at  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
) PARTITION BY RANGE (collected_at);

-- Enable RLS
ALTER TABLE agent_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_metrics FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'agent_metrics' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON agent_metrics
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Function to create a weekly partition
CREATE OR REPLACE FUNCTION create_metric_partition(week_start DATE)
RETURNS void AS $$
DECLARE
  partition_name TEXT;
  week_end DATE;
BEGIN
  week_end := week_start + INTERVAL '7 days';
  partition_name := 'agent_metrics_' || TO_CHAR(week_start, 'YYYY_MM_DD');

  IF NOT EXISTS (
    SELECT 1 FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relname = partition_name AND n.nspname = 'public'
  ) THEN
    EXECUTE format(
      'CREATE TABLE %I PARTITION OF agent_metrics
       FOR VALUES FROM (%L) TO (%L)',
      partition_name,
      week_start::TIMESTAMPTZ,
      week_end::TIMESTAMPTZ
    );
  END IF;
END;
$$ LANGUAGE plpgsql;

-- Create partitions: 4 weeks back + current + 4 weeks forward
DO $$
DECLARE
  i INT;
  week_start DATE;
BEGIN
  FOR i IN -4..4 LOOP
    -- Calculate Monday of the current week + offset
    week_start := DATE_TRUNC('week', CURRENT_DATE)::DATE + (i * 7);
    PERFORM create_metric_partition(week_start);
  END LOOP;
END
$$;

-- Indexes on parent table (inherited by partitions)
CREATE INDEX IF NOT EXISTS idx_agent_metrics_tenant_agent_time
  ON agent_metrics (tenant_id, agent_id, collected_at DESC);

CREATE INDEX IF NOT EXISTS idx_agent_metrics_tenant_name_time
  ON agent_metrics (tenant_id, metric_name, collected_at DESC);

-- Grant permissions
GRANT SELECT, INSERT, DELETE ON agent_metrics TO app_user;
