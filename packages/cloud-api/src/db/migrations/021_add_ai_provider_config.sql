-- Migration: 021_add_ai_provider_config
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS ai_provider_config JSONB DEFAULT NULL;
