-- Migration 035: Chat integrations (Slack/Teams)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'chat_channel_mode') THEN
    CREATE TYPE chat_channel_mode AS ENUM ('slack', 'teams', 'both', 'none');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS tenant_chat_integrations (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  slack_webhook_url TEXT,
  slack_channel TEXT,
  slack_app_token TEXT,
  teams_webhook_url TEXT,
  teams_channel TEXT,
  channel_mode chat_channel_mode NOT NULL DEFAULT 'none',
  event_channels JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tenant_chat_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_chat_integrations FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tenant_chat_integrations' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON tenant_chat_integrations
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_chat_integrations TO app_user;
