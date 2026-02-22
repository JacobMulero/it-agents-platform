-- Migration 028: Inventory snapshots and change tracking

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'inventory_change_type') THEN
    CREATE TYPE inventory_change_type AS ENUM ('added', 'removed', 'updated', 'changed', 'opened', 'closed');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'inventory_item_type') THEN
    CREATE TYPE inventory_item_type AS ENUM ('package', 'service', 'port', 'user', 'certificate');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS inventory_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  collected_at TIMESTAMPTZ NOT NULL,
  snapshot JSONB NOT NULL DEFAULT '{}',
  snapshot_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inventory_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_snapshots FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'inventory_snapshots' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON inventory_snapshots
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_inventory_snapshots_tenant_agent_created
  ON inventory_snapshots (tenant_id, agent_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_snapshots_hash
  ON inventory_snapshots (tenant_id, agent_id, snapshot_hash);

CREATE INDEX IF NOT EXISTS idx_inventory_snapshots_snapshot_gin
  ON inventory_snapshots USING GIN (snapshot);

GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_snapshots TO app_user;

CREATE TABLE IF NOT EXISTS inventory_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  agent_id UUID NOT NULL REFERENCES agents(id) ON DELETE CASCADE,
  snapshot_id UUID NOT NULL REFERENCES inventory_snapshots(id) ON DELETE CASCADE,
  change_type inventory_change_type NOT NULL,
  item_type inventory_item_type NOT NULL,
  item_name TEXT NOT NULL,
  old_value JSONB,
  new_value JSONB,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE inventory_changes ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_changes FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'inventory_changes' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON inventory_changes
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_inventory_changes_tenant_agent_detected
  ON inventory_changes (tenant_id, agent_id, detected_at DESC);

CREATE INDEX IF NOT EXISTS idx_inventory_changes_snapshot
  ON inventory_changes (snapshot_id);

CREATE INDEX IF NOT EXISTS idx_inventory_changes_item
  ON inventory_changes (tenant_id, item_type, item_name);

GRANT SELECT, INSERT, UPDATE, DELETE ON inventory_changes TO app_user;
