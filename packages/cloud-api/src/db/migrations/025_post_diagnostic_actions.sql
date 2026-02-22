-- Migration 025: Post-diagnostic execution tracking

-- Effectiveness enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'recommendation_effectiveness') THEN
    CREATE TYPE recommendation_effectiveness AS ENUM ('resolved', 'no_change', 'worsened');
  END IF;
END
$$;

-- Execution status enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'diagnostic_action_execution_status') THEN
    CREATE TYPE diagnostic_action_execution_status AS ENUM ('pending', 'executing', 'completed', 'failed');
  END IF;
END
$$;

ALTER TABLE commands
  ADD COLUMN IF NOT EXISTS metadata JSONB;

ALTER TABLE diagnostics
  ADD COLUMN IF NOT EXISTS recommendation_result JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE diagnostic_actions
  ADD COLUMN IF NOT EXISTS execution_status diagnostic_action_execution_status NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS effectiveness recommendation_effectiveness,
  ADD COLUMN IF NOT EXISTS executed_at TIMESTAMPTZ;
