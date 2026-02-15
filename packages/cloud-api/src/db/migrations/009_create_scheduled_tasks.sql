-- Schedule type enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'schedule_type') THEN
    CREATE TYPE schedule_type AS ENUM ('at', 'every', 'cron');
  END IF;
END
$$;

-- Task mode enum (IA-first: restricts AI capabilities)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_mode') THEN
    CREATE TYPE task_mode AS ENUM ('analysis', 'action', 'maintenance');
  END IF;
END
$$;

-- Task model preference enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'task_model') THEN
    CREATE TYPE task_model AS ENUM ('fast', 'standard', 'deep');
  END IF;
END
$$;

-- Scheduled tasks table (IA-first: prompt-based, not command-based)
CREATE TABLE IF NOT EXISTS scheduled_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES agents(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  name VARCHAR(100) NOT NULL,
  prompt TEXT NOT NULL,
  prompt_version INTEGER NOT NULL DEFAULT 1,
  schedule_type schedule_type NOT NULL,
  schedule_value TEXT NOT NULL,
  timeout_seconds INTEGER NOT NULL DEFAULT 300,
  mode task_mode NOT NULL DEFAULT 'analysis',
  model task_model NOT NULL DEFAULT 'fast',
  max_retries INTEGER NOT NULL DEFAULT 3,
  backoff_base_seconds INTEGER NOT NULL DEFAULT 60,
  backoff_cap_seconds INTEGER NOT NULL DEFAULT 3600,
  enabled BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

-- Enable RLS
ALTER TABLE scheduled_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE scheduled_tasks FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'scheduled_tasks' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON scheduled_tasks
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_agent_id ON scheduled_tasks(agent_id);
CREATE INDEX IF NOT EXISTS idx_scheduled_tasks_tenant_id ON scheduled_tasks(tenant_id);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON scheduled_tasks TO app_user;

-- Task executions history
CREATE TABLE IF NOT EXISTS task_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id UUID NOT NULL REFERENCES scheduled_tasks(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  status VARCHAR(20) NOT NULL,
  mode task_mode NOT NULL DEFAULT 'analysis',
  model task_model NOT NULL DEFAULT 'fast',
  prompt_version INTEGER NOT NULL DEFAULT 1,
  duration_ms INTEGER,
  output_preview TEXT,
  run_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE task_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE task_executions FORCE ROW LEVEL SECURITY;

-- RLS policy
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'task_executions' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON task_executions
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Index for execution history queries
CREATE INDEX IF NOT EXISTS idx_task_executions_task_run ON task_executions(task_id, run_at DESC);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON task_executions TO app_user;
