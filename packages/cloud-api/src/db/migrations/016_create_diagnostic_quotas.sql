-- Diagnostic quotas: tracks monthly AI diagnostic usage per tenant
CREATE TABLE IF NOT EXISTS diagnostic_quotas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    month VARCHAR(7) NOT NULL, -- YYYY-MM
    count INTEGER NOT NULL DEFAULT 0,
    "limit" INTEGER NOT NULL DEFAULT 50,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, month)
);

-- RLS
ALTER TABLE diagnostic_quotas ENABLE ROW LEVEL SECURITY;
ALTER TABLE diagnostic_quotas FORCE ROW LEVEL SECURITY;

CREATE POLICY diagnostic_quotas_select ON diagnostic_quotas
    FOR SELECT TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostic_quotas_insert ON diagnostic_quotas
    FOR INSERT TO app_user
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

CREATE POLICY diagnostic_quotas_update ON diagnostic_quotas
    FOR UPDATE TO app_user
    USING (tenant_id = current_setting('rls.tenant_id')::UUID)
    WITH CHECK (tenant_id = current_setting('rls.tenant_id')::UUID);

-- Index for fast lookup
CREATE INDEX idx_diagnostic_quotas_tenant_month ON diagnostic_quotas(tenant_id, month);

-- Grants
GRANT SELECT, INSERT, UPDATE ON diagnostic_quotas TO app_user;
