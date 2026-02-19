-- Diagnostic status enum
DO $$ BEGIN
    CREATE TYPE diagnostic_status AS ENUM ('pending', 'analyzing', 'completed', 'failed', 'timeout');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Diagnostic action status enum
DO $$ BEGIN
    CREATE TYPE diagnostic_action_status AS ENUM ('pending', 'accepted', 'modified', 'dismissed', 'executed');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Diagnostics table
CREATE TABLE IF NOT EXISTS diagnostics (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    agent_id UUID NOT NULL REFERENCES agents(id),
    alert_id UUID NULL,
    trigger VARCHAR(20) NOT NULL DEFAULT 'manual', -- 'manual' or 'alert'
    status diagnostic_status NOT NULL DEFAULT 'pending',
    context_snapshot JSONB,
    ai_response JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

-- RLS
ALTER TABLE diagnostics ENABLE ROW LEVEL SECURITY;
ALTER TABLE diagnostics FORCE ROW LEVEL SECURITY;

CREATE POLICY diagnostics_select ON diagnostics
    FOR SELECT TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostics_insert ON diagnostics
    FOR INSERT TO app_user
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostics_update ON diagnostics
    FOR UPDATE TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID)
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE INDEX idx_diagnostics_agent ON diagnostics(tenant_id, agent_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE ON diagnostics TO app_user;

-- Diagnostic actions table
CREATE TABLE IF NOT EXISTS diagnostic_actions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    diagnostic_id UUID NOT NULL REFERENCES diagnostics(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    "order" INTEGER NOT NULL,
    description TEXT NOT NULL,
    command TEXT,
    risk_level risk_level NOT NULL DEFAULT 'low',
    expected_outcome TEXT,
    status diagnostic_action_status NOT NULL DEFAULT 'pending',
    modified_command TEXT,
    command_id UUID REFERENCES commands(id),
    decided_at TIMESTAMPTZ
);

-- RLS
ALTER TABLE diagnostic_actions ENABLE ROW LEVEL SECURITY;
ALTER TABLE diagnostic_actions FORCE ROW LEVEL SECURITY;

CREATE POLICY diagnostic_actions_select ON diagnostic_actions
    FOR SELECT TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostic_actions_insert ON diagnostic_actions
    FOR INSERT TO app_user
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostic_actions_update ON diagnostic_actions
    FOR UPDATE TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID)
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE INDEX idx_diagnostic_actions_diagnostic ON diagnostic_actions(diagnostic_id);

GRANT SELECT, INSERT, UPDATE ON diagnostic_actions TO app_user;
