-- Registration tokens for agent enrollment
CREATE TABLE IF NOT EXISTS registration_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  token_hash VARCHAR(64) NOT NULL,
  type VARCHAR(20) NOT NULL DEFAULT 'one-use' CHECK (type IN ('one-use', 'multi-use')),
  max_uses INTEGER NOT NULL DEFAULT 1,
  use_count INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  label VARCHAR(255),
  revoked BOOLEAN NOT NULL DEFAULT false,
  revoked_at TIMESTAMPTZ,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE registration_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE registration_tokens FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'registration_tokens' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON registration_tokens
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Indices
CREATE INDEX IF NOT EXISTS idx_registration_tokens_tenant_id ON registration_tokens(tenant_id);
CREATE INDEX IF NOT EXISTS idx_registration_tokens_token_hash ON registration_tokens(token_hash);

-- Grant permissions to app_user
GRANT SELECT, INSERT, UPDATE, DELETE ON registration_tokens TO app_user;
