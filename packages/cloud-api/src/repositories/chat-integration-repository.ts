import type pg from 'pg';
import type { ChatIntegrationConfig, ChatIntegrationConfigInput, ChatEventChannelOverrides } from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

function normalizeEventChannels(raw: unknown): ChatEventChannelOverrides {
  if (!raw) return {};
  if (typeof raw === 'object') return raw as ChatEventChannelOverrides;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return parsed as ChatEventChannelOverrides;
      }
    } catch {
      return {};
    }
  }
  return {};
}

function normalizeRow(row: ChatIntegrationConfig): ChatIntegrationConfig {
  return {
    ...row,
    event_channels: normalizeEventChannels(row.event_channels),
  };
}

export async function getChatIntegrationConfig(
  pool: pg.Pool,
  tenantId: string,
): Promise<ChatIntegrationConfig | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ChatIntegrationConfig>(
      `SELECT tenant_id, slack_webhook_url, slack_channel, slack_app_token,
              teams_webhook_url, teams_channel, channel_mode, event_channels,
              created_at, updated_at
       FROM tenant_chat_integrations
       WHERE tenant_id = $1`,
      [tenantId],
    );

    if (!rows[0]) return null;
    return normalizeRow(rows[0]);
  });
}

export async function getOrCreateChatIntegrationConfig(
  pool: pg.Pool,
  tenantId: string,
): Promise<ChatIntegrationConfig> {
  return withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      'INSERT INTO tenant_chat_integrations (tenant_id) VALUES ($1) ON CONFLICT (tenant_id) DO NOTHING',
      [tenantId],
    );

    const { rows } = await client.query<ChatIntegrationConfig>(
      `SELECT tenant_id, slack_webhook_url, slack_channel, slack_app_token,
              teams_webhook_url, teams_channel, channel_mode, event_channels,
              created_at, updated_at
       FROM tenant_chat_integrations
       WHERE tenant_id = $1`,
      [tenantId],
    );

    return normalizeRow(rows[0]);
  });
}

export async function updateChatIntegrationConfig(
  pool: pg.Pool,
  tenantId: string,
  updates: ChatIntegrationConfigInput,
): Promise<ChatIntegrationConfig> {
  return withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      'INSERT INTO tenant_chat_integrations (tenant_id) VALUES ($1) ON CONFLICT (tenant_id) DO NOTHING',
      [tenantId],
    );

    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if ('slack_webhook_url' in updates) {
      fields.push(`slack_webhook_url = $${idx++}`);
      params.push(updates.slack_webhook_url ?? null);
    }
    if ('slack_channel' in updates) {
      fields.push(`slack_channel = $${idx++}`);
      params.push(updates.slack_channel ?? null);
    }
    if ('slack_app_token' in updates) {
      fields.push(`slack_app_token = $${idx++}`);
      params.push(updates.slack_app_token ?? null);
    }
    if ('teams_webhook_url' in updates) {
      fields.push(`teams_webhook_url = $${idx++}`);
      params.push(updates.teams_webhook_url ?? null);
    }
    if ('teams_channel' in updates) {
      fields.push(`teams_channel = $${idx++}`);
      params.push(updates.teams_channel ?? null);
    }
    if ('channel_mode' in updates) {
      fields.push(`channel_mode = $${idx++}`);
      params.push(updates.channel_mode ?? 'none');
    }
    if ('event_channels' in updates) {
      fields.push(`event_channels = $${idx++}`);
      params.push(JSON.stringify(updates.event_channels ?? {}));
    }

    if (fields.length === 0) {
      const existing = await client.query<ChatIntegrationConfig>(
        `SELECT tenant_id, slack_webhook_url, slack_channel, slack_app_token,
                teams_webhook_url, teams_channel, channel_mode, event_channels,
                created_at, updated_at
         FROM tenant_chat_integrations
         WHERE tenant_id = $1`,
        [tenantId],
      );
      return normalizeRow(existing.rows[0]);
    }

    fields.push('updated_at = NOW()');
    params.push(tenantId);

    const { rows } = await client.query<ChatIntegrationConfig>(
      `UPDATE tenant_chat_integrations
       SET ${fields.join(', ')}
       WHERE tenant_id = $${idx}
       RETURNING tenant_id, slack_webhook_url, slack_channel, slack_app_token,
                 teams_webhook_url, teams_channel, channel_mode, event_channels,
                 created_at, updated_at`,
      params,
    );

    return normalizeRow(rows[0]);
  });
}
