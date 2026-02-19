-- HIST-047: Extend tenants table with disabled_at and unique name
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

-- Ensure tenant names are unique
ALTER TABLE tenants ADD CONSTRAINT tenants_name_unique UNIQUE (name);
