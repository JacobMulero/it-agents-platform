-- Migration 032: Email notifications (preferences, configs, logs, unsubscribe)

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_digest_frequency') THEN
    CREATE TYPE notification_digest_frequency AS ENUM ('daily', 'weekly');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'email_provider_type') THEN
    CREATE TYPE email_provider_type AS ENUM ('smtp', 'azure');
  END IF;
END
$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'notification_status') THEN
    CREATE TYPE notification_status AS ENUM ('sent', 'failed', 'throttled');
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS tenant_email_configs (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  provider_type email_provider_type NOT NULL DEFAULT 'smtp',
  smtp_host TEXT,
  smtp_port INTEGER,
  smtp_user TEXT,
  smtp_password TEXT,
  smtp_from_address TEXT,
  azure_connection_string TEXT,
  azure_from_address TEXT,
  throttle_per_hour INTEGER NOT NULL DEFAULT 20,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE tenant_email_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_email_configs FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'tenant_email_configs' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON tenant_email_configs
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS user_notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  alert_critical BOOLEAN NOT NULL DEFAULT true,
  alert_warning BOOLEAN NOT NULL DEFAULT false,
  approval_pending BOOLEAN NOT NULL DEFAULT true,
  agent_offline BOOLEAN NOT NULL DEFAULT true,
  diagnostic_completed BOOLEAN NOT NULL DEFAULT true,
  self_healing_executed BOOLEAN NOT NULL DEFAULT true,
  digest_enabled BOOLEAN NOT NULL DEFAULT false,
  digest_frequency notification_digest_frequency NOT NULL DEFAULT 'daily',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE user_notification_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_notification_preferences FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'user_notification_preferences' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON user_notification_preferences
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_user_notification_preferences_tenant
  ON user_notification_preferences (tenant_id, user_id);

CREATE TABLE IF NOT EXISTS notifications_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  status notification_status NOT NULL,
  subject TEXT NOT NULL,
  body_html TEXT NOT NULL,
  provider_type email_provider_type NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  digest_batch_at TIMESTAMPTZ,
  digest_sent_at TIMESTAMPTZ
);

ALTER TABLE notifications_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications_log FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'notifications_log' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON notifications_log
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

CREATE INDEX IF NOT EXISTS idx_notifications_log_tenant_created
  ON notifications_log (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_log_tenant_status
  ON notifications_log (tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_notifications_log_tenant_user
  ON notifications_log (tenant_id, user_id);

CREATE TABLE IF NOT EXISTS notification_unsubscribe_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  preference_key TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  used_at TIMESTAMPTZ
);

ALTER TABLE notification_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_unsubscribe_tokens FORCE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE tablename = 'notification_unsubscribe_tokens' AND policyname = 'tenant_isolation'
  ) THEN
    CREATE POLICY tenant_isolation ON notification_unsubscribe_tokens
      USING (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid)
      WITH CHECK (tenant_id = NULLIF(current_setting('rls.tenant_id', true), '')::uuid);
  END IF;
END
$$;

GRANT SELECT, INSERT, UPDATE, DELETE ON tenant_email_configs TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON user_notification_preferences TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications_log TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON notification_unsubscribe_tokens TO app_user;
