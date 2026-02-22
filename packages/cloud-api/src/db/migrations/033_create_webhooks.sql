-- Migration 033: Webhooks configurables y log de entregas

CREATE TABLE IF NOT EXISTS webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  secret TEXT NOT NULL,
  events TEXT[] NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT true,
  description TEXT,
  headers JSONB,
  filter_agent_id UUID,
  filter_severity INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE webhooks ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhooks FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'webhooks' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON webhooks
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_webhooks_tenant_enabled ON webhooks (tenant_id, enabled);
CREATE INDEX IF NOT EXISTS idx_webhooks_tenant_created ON webhooks (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_webhooks_events ON webhooks USING GIN (events);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  webhook_id UUID NOT NULL REFERENCES webhooks(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status_code INTEGER,
  response_time_ms INTEGER,
  success BOOLEAN NOT NULL DEFAULT false,
  request_payload JSONB NOT NULL,
  response_body TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE webhook_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE webhook_deliveries FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'webhook_deliveries' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON webhook_deliveries
      USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_webhook_created
  ON webhook_deliveries (webhook_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON webhooks TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON webhook_deliveries TO app_user;
