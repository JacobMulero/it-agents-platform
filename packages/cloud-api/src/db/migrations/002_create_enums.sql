-- Agent status enum (aligned with @it-agents/shared AgentStatusEnum)
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'agent_status') THEN
    CREATE TYPE agent_status AS ENUM ('pending', 'online', 'offline', 'busy', 'error', 'maintenance');
  END IF;
END
$$;

-- User role enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role') THEN
    CREATE TYPE user_role AS ENUM ('admin', 'operator', 'viewer');
  END IF;
END
$$;
