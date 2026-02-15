-- Template mode enum
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'template_mode') THEN
    CREATE TYPE template_mode AS ENUM ('prompt', 'strict');
  END IF;
END
$$;

-- Prompt templates table
CREATE TABLE IF NOT EXISTS prompt_templates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  name VARCHAR(100) NOT NULL,
  description TEXT,
  prompt TEXT NOT NULL,
  mode template_mode NOT NULL DEFAULT 'prompt',
  parameters JSONB NOT NULL DEFAULT '[]',
  timeout_seconds INTEGER NOT NULL DEFAULT 300,
  category VARCHAR(50),
  is_system BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE prompt_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE prompt_templates FORCE ROW LEVEL SECURITY;

-- RLS policy: tenant isolation
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'prompt_templates' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON prompt_templates
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

-- Unique constraint: no duplicate names per tenant
CREATE UNIQUE INDEX IF NOT EXISTS idx_prompt_templates_tenant_name
  ON prompt_templates(tenant_id, name);

-- Index for tenant queries
CREATE INDEX IF NOT EXISTS idx_prompt_templates_tenant_id
  ON prompt_templates(tenant_id);

-- Grant permissions
GRANT SELECT, INSERT, UPDATE, DELETE ON prompt_templates TO app_user;
