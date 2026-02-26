DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'command_type') THEN
    CREATE TYPE command_type AS ENUM ('command', 'prompt');
  END IF;
END $$;
ALTER TABLE commands ADD COLUMN IF NOT EXISTS type command_type NOT NULL DEFAULT 'command';
