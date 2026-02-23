import type pg from 'pg';
import type {
  NotificationPreferences,
  NotificationPreferencesUpdate,
  NotificationLogEntry,
  NotificationLogFilters,
  EmailProviderType,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

export interface TenantEmailConfig {
  tenant_id: string;
  provider_type: EmailProviderType;
  smtp_host: string | null;
  smtp_port: number | null;
  smtp_user: string | null;
  smtp_password: string | null;
  smtp_from_address: string | null;
  azure_connection_string: string | null;
  azure_from_address: string | null;
  throttle_per_hour: number;
}

const DEFAULT_PREFERENCES: Omit<NotificationPreferences, 'tenant_id' | 'user_id' | 'created_at' | 'updated_at'> = {
  alert_critical: true,
  alert_warning: false,
  approval_pending: true,
  agent_offline: true,
  diagnostic_completed: true,
  self_healing_executed: true,
  push_enabled: false,
  digest_enabled: false,
  digest_frequency: 'daily',
};

export async function getTenantEmailConfig(
  pool: pg.Pool,
  tenantId: string,
): Promise<TenantEmailConfig | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<TenantEmailConfig>(
      `SELECT tenant_id, provider_type, smtp_host, smtp_port, smtp_user, smtp_password, smtp_from_address,
              azure_connection_string, azure_from_address, throttle_per_hour
       FROM tenant_email_configs WHERE tenant_id = $1`,
      [tenantId],
    );
    return rows[0] ?? null;
  });
}

export async function getOrCreateNotificationPreferences(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
): Promise<NotificationPreferences> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<NotificationPreferences>(
      'SELECT * FROM user_notification_preferences WHERE tenant_id = $1 AND user_id = $2',
      [tenantId, userId],
    );

    if (rows[0]) return rows[0];

    const insert = await client.query<NotificationPreferences>(
      `INSERT INTO user_notification_preferences
        (tenant_id, user_id, alert_critical, alert_warning, approval_pending, agent_offline,
         diagnostic_completed, self_healing_executed, push_enabled, digest_enabled, digest_frequency)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       RETURNING *`,
      [
        tenantId,
        userId,
        DEFAULT_PREFERENCES.alert_critical,
        DEFAULT_PREFERENCES.alert_warning,
        DEFAULT_PREFERENCES.approval_pending,
        DEFAULT_PREFERENCES.agent_offline,
        DEFAULT_PREFERENCES.diagnostic_completed,
        DEFAULT_PREFERENCES.self_healing_executed,
        DEFAULT_PREFERENCES.push_enabled,
        DEFAULT_PREFERENCES.digest_enabled,
        DEFAULT_PREFERENCES.digest_frequency,
      ],
    );

    return insert.rows[0];
  });
}

export async function updateNotificationPreferences(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  updates: NotificationPreferencesUpdate,
): Promise<NotificationPreferences> {
  return withTenantContext(pool, tenantId, async (client) => {
    const existing = await client.query<NotificationPreferences>(
      'SELECT * FROM user_notification_preferences WHERE tenant_id = $1 AND user_id = $2',
      [tenantId, userId],
    );

    if (!existing.rows[0]) {
      await client.query(
        `INSERT INTO user_notification_preferences (tenant_id, user_id)
         VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`,
        [tenantId, userId],
      );
    }

    const fields: Array<keyof NotificationPreferencesUpdate> = [
      'alert_critical',
      'alert_warning',
      'approval_pending',
      'agent_offline',
      'diagnostic_completed',
      'self_healing_executed',
      'push_enabled',
      'digest_enabled',
      'digest_frequency',
    ];

    const setClauses: string[] = [];
    const params: unknown[] = [tenantId, userId];
    let idx = 3;

    for (const field of fields) {
      if (updates[field] !== undefined) {
        const fieldName = String(field);
        setClauses.push(`${fieldName} = $${idx++}`);
        params.push(updates[field]);
      }
    }

    if (setClauses.length === 0) {
      const { rows } = await client.query<NotificationPreferences>(
        'SELECT * FROM user_notification_preferences WHERE tenant_id = $1 AND user_id = $2',
        [tenantId, userId],
      );
      return rows[0];
    }

    setClauses.push('updated_at = NOW()');

    const { rows } = await client.query<NotificationPreferences>(
      `UPDATE user_notification_preferences
       SET ${setClauses.join(', ')}
       WHERE tenant_id = $1 AND user_id = $2
       RETURNING *`,
      params,
    );

    return rows[0];
  });
}

export async function disableNotificationPreference(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  preferenceKey: string,
): Promise<NotificationPreferences | null> {
  const allowed = [
    'alert_critical',
    'alert_warning',
    'approval_pending',
    'agent_offline',
    'diagnostic_completed',
    'self_healing_executed',
  ];
  if (!allowed.includes(preferenceKey)) return null;

  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<NotificationPreferences>(
      `UPDATE user_notification_preferences
       SET ${preferenceKey} = false, updated_at = NOW()
       WHERE tenant_id = $1 AND user_id = $2
       RETURNING *`,
      [tenantId, userId],
    );
    return rows[0] ?? null;
  });
}

export async function insertNotificationLog(
  pool: pg.Pool,
  tenantId: string,
  input: {
    user_id: string;
    event_type: string;
    status: NotificationLogEntry['status'];
    subject: string;
    body_html: string;
    provider_type: EmailProviderType;
    attempts?: number;
    error_message?: string | null;
    sent_at?: string | null;
    digest_batch_at?: string | null;
    digest_sent_at?: string | null;
  },
): Promise<NotificationLogEntry> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<NotificationLogEntry>(
      `INSERT INTO notifications_log
        (tenant_id, user_id, event_type, status, subject, body_html, provider_type, attempts, error_message, sent_at, digest_batch_at, digest_sent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING *`,
      [
        tenantId,
        input.user_id,
        input.event_type,
        input.status,
        input.subject,
        input.body_html,
        input.provider_type,
        input.attempts ?? 0,
        input.error_message ?? null,
        input.sent_at ?? null,
        input.digest_batch_at ?? null,
        input.digest_sent_at ?? null,
      ],
    );
    return rows[0];
  });
}

function clampLimit(limit?: number): number {
  const defaultLimit = 50;
  if (!limit || Number.isNaN(limit)) return defaultLimit;
  return Math.min(Math.max(limit, 1), 200);
}

function clampOffset(offset?: number): number {
  if (!offset || Number.isNaN(offset)) return 0;
  return Math.max(offset, 0);
}

export async function listNotificationLogs(
  pool: pg.Pool,
  tenantId: string,
  filters: NotificationLogFilters,
): Promise<{ rows: NotificationLogEntry[]; total: number; limit: number; offset: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = clampLimit(filters.limit);
    const offset = clampOffset(filters.offset);
    const params: unknown[] = [tenantId];
    const conditions = ['tenant_id = $1'];
    let idx = 2;

    if (filters.status) {
      conditions.push(`status = $${idx++}`);
      params.push(filters.status);
    }

    const where = conditions.join(' AND ');

    const countResult = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM notifications_log WHERE ${where}`,
      params,
    );

    const dataResult = await client.query<NotificationLogEntry>(
      `SELECT * FROM notifications_log WHERE ${where} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0, limit, offset };
  });
}

export async function countSentNotifications(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  since: string,
): Promise<number> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM notifications_log
       WHERE tenant_id = $1 AND user_id = $2 AND status = 'sent' AND created_at >= $3`,
      [tenantId, userId, since],
    );
    return rows[0]?.total ?? 0;
  });
}

export async function listThrottledNotificationsForDigest(
  pool: pg.Pool,
  tenantId: string,
  now: string,
): Promise<NotificationLogEntry[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<NotificationLogEntry>(
      `SELECT * FROM notifications_log
       WHERE tenant_id = $1 AND status = 'throttled' AND digest_batch_at IS NOT NULL AND digest_batch_at <= $2
       ORDER BY digest_batch_at ASC`,
      [tenantId, now],
    );
    return rows;
  });
}

export async function markDigestNotificationsSent(
  pool: pg.Pool,
  tenantId: string,
  logIds: string[],
  sentAt: string,
): Promise<void> {
  if (logIds.length === 0) return;
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE notifications_log
       SET digest_sent_at = $1
       WHERE tenant_id = $2 AND id = ANY($3::uuid[])`,
      [sentAt, tenantId, logIds],
    );
  });
}

export async function createUnsubscribeToken(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  preferenceKey: string,
  token: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `INSERT INTO notification_unsubscribe_tokens (tenant_id, user_id, preference_key, token)
       VALUES ($1, $2, $3, $4)`,
      [tenantId, userId, preferenceKey, token],
    );
  });
}

export async function consumeUnsubscribeToken(
  pool: pg.Pool,
  tenantId: string,
  token: string,
): Promise<{ user_id: string; preference_key: string } | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ user_id: string; preference_key: string; used_at: string | null }>(
      `SELECT user_id, preference_key, used_at
       FROM notification_unsubscribe_tokens
       WHERE tenant_id = $1 AND token = $2`,
      [tenantId, token],
    );

    const row = rows[0];
    if (!row || row.used_at) return null;

    await client.query(
      `UPDATE notification_unsubscribe_tokens SET used_at = NOW() WHERE tenant_id = $1 AND token = $2`,
      [tenantId, token],
    );

    return { user_id: row.user_id, preference_key: row.preference_key };
  });
}

export async function getUserEmail(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
): Promise<{ email: string; display_name: string | null } | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ email: string; display_name: string | null }>(
      'SELECT email, display_name FROM users WHERE tenant_id = $1 AND id = $2',
      [tenantId, userId],
    );
    return rows[0] ?? null;
  });
}

export async function upsertPushSubscription(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  input: { endpoint: string; p256dh: string; auth: string },
): Promise<{ id: string; endpoint: string; p256dh: string; auth: string }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      `INSERT INTO user_push_subscriptions (tenant_id, user_id, endpoint, p256dh, auth)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (tenant_id, user_id, endpoint)
       DO UPDATE SET p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth, updated_at = NOW()
       RETURNING id, endpoint, p256dh, auth`,
      [tenantId, userId, input.endpoint, input.p256dh, input.auth],
    );
    return rows[0];
  });
}

export async function listPushSubscriptions(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
): Promise<Array<{ id: string; endpoint: string; p256dh: string; auth: string }>> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ id: string; endpoint: string; p256dh: string; auth: string }>(
      `SELECT id, endpoint, p256dh, auth
       FROM user_push_subscriptions
       WHERE tenant_id = $1 AND user_id = $2
       ORDER BY created_at DESC`,
      [tenantId, userId],
    );
    return rows;
  });
}

export async function deletePushSubscription(
  pool: pg.Pool,
  tenantId: string,
  userId: string,
  endpoint: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `DELETE FROM user_push_subscriptions
       WHERE tenant_id = $1 AND user_id = $2 AND endpoint = $3`,
      [tenantId, userId, endpoint],
    );
  });
}
