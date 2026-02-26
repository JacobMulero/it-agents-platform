import { randomUUID } from 'node:crypto';
import { createTransport } from 'nodemailer';
import type pg from 'pg';
import type {
  NotificationPreferences,
  NotificationPreferencesUpdate,
  NotificationPreferenceKey,
  NotificationDigestFrequency,
  NotificationDigest,
  NotificationDigestSummary,
  NotificationLogEntry,
  EmailProviderType,
} from '@it-agents/shared';
import {
  getTenantEmailConfig,
  getOrCreateNotificationPreferences,
  updateNotificationPreferences,
  disableNotificationPreference,
  insertNotificationLog,
  listNotificationLogs,
  countSentNotifications,
  listThrottledNotificationsForDigest,
  markDigestNotificationsSent,
  createUnsubscribeToken,
  consumeUnsubscribeToken,
  getUserEmail,
} from '../../repositories/notification-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface EmailProvider {
  type: EmailProviderType;
  from: string;
  send: (input: { to: string; subject: string; html: string }) => Promise<void>;
}

export interface NotificationServiceDeps {
  pool: pg.Pool;
  logger: { info: Function; warn?: Function; error: Function };
  baseUrl?: string;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  emailProviderFactory?: (tenantId: string) => Promise<EmailProvider>;
}

const DEFAULT_SLEEP = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function getBaseUrl(): string {
  if (process.env.CLOUD_API_PUBLIC_URL) return process.env.CLOUD_API_PUBLIC_URL;
  const port = process.env.CLOUD_API_PORT ?? '3001';
  return `http://localhost:${port}`;
}

export function renderNotificationTemplate(input: {
  tenantName: string;
  logoUrl?: string | null;
  title: string;
  detail: string;
  actionUrl: string;
  unsubscribeUrl: string;
}): string {
  const logoHtml = input.logoUrl
    ? `<img src="${input.logoUrl}" alt="${input.tenantName} logo" style="height:40px; margin-bottom:16px;" />`
    : `<div style="font-size:18px; font-weight:600; margin-bottom:16px;">${input.tenantName}</div>`;

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${input.title}</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 0; background: #f6f7fb;">
  <div style="max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border-radius: 12px;">
    ${logoHtml}
    <h2 style="margin-top: 0; color: #1f2933;">${input.title}</h2>
    <p style="color: #4b5563;">${input.detail}</p>
    <a href="${input.actionUrl}" style="display:inline-block; margin-top:16px; padding:10px 16px; background:#2563eb; color:#fff; text-decoration:none; border-radius:6px;">Ver en dashboard</a>
    <hr style="border:none; border-top:1px solid #e5e7eb; margin:24px 0;" />
    <p style="font-size:12px; color:#6b7280;">Si no quieres recibir este tipo de email, puedes darte de baja aquí:</p>
    <a href="${input.unsubscribeUrl}" style="font-size:12px; color:#2563eb;">Unsubscribe</a>
  </div>
</body>
</html>`;
}

function renderDigestTemplate(input: {
  tenantName: string;
  title: string;
  summary: NotificationDigestSummary;
  actionUrl: string;
  unsubscribeUrl: string;
}): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${input.title}</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 0; background: #f6f7fb;">
  <div style="max-width: 600px; margin: 0 auto; padding: 24px; background: #ffffff; border-radius: 12px;">
    <h2 style="margin-top: 0; color: #1f2933;">${input.title}</h2>
    <ul style="color:#4b5563; padding-left: 18px;">
      <li>Alertas activas: ${input.summary.alerts_active}</li>
      <li>Approval requests pendientes: ${input.summary.approvals_pending}</li>
      <li>Agents offline: ${input.summary.agents_offline}</li>
      <li>Acciones IA registradas: ${input.summary.ai_actions.total}</li>
    </ul>
    <a href="${input.actionUrl}" style="display:inline-block; margin-top:16px; padding:10px 16px; background:#2563eb; color:#fff; text-decoration:none; border-radius:6px;">Abrir dashboard</a>
    <hr style="border:none; border-top:1px solid #e5e7eb; margin:24px 0;" />
    <p style="font-size:12px; color:#6b7280;">Gestiona tus preferencias de email o baja aquí:</p>
    <a href="${input.unsubscribeUrl}" style="font-size:12px; color:#2563eb;">Unsubscribe</a>
  </div>
</body>
</html>`;
}

function endOfHour(now: Date): Date {
  const next = new Date(now);
  next.setMinutes(59, 59, 999);
  return next;
}

async function getTenantBranding(pool: pg.Pool, tenantId: string): Promise<{ name: string; logoUrl?: string | null }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ name: string; logo_url: string | null }>(
      `SELECT name, (settings->>'logo_url') AS logo_url FROM tenants WHERE id = $1`,
      [tenantId],
    );
    const row = rows[0];
    return { name: row?.name ?? tenantId, logoUrl: row?.logo_url ?? null };
  });
}

async function resolveEmailProvider(pool: pg.Pool, tenantId: string): Promise<EmailProvider> {
  const config = await getTenantEmailConfig(pool, tenantId);
  if (!config) {
    throw new Error('EMAIL_CONFIG_MISSING');
  }

  if (config.provider_type === 'azure') {
    if (!config.azure_from_address || !config.azure_connection_string) {
      throw new Error('EMAIL_CONFIG_INCOMPLETE');
    }
    const connectionString = config.azure_connection_string;
    const fromAddress = config.azure_from_address;
    return {
      type: 'azure',
      from: fromAddress,
      send: async (input) => {
        // Azure Communication Services REST API
        const url = new URL(connectionString);
        const endpoint = `${url.protocol}//${url.host}`;
        const accessKey = url.searchParams.get('accesskey') ?? '';
        const response = await fetch(`${endpoint}/emails:send?api-version=2023-03-31`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${accessKey}`,
          },
          body: JSON.stringify({
            senderAddress: fromAddress,
            content: { subject: input.subject, html: input.html },
            recipients: { to: [{ address: input.to }] },
          }),
        });
        if (!response.ok) {
          throw new Error(`Azure email failed: ${response.status} ${response.statusText}`);
        }
      },
    };
  }

  if (!config.smtp_from_address || !config.smtp_host) {
    throw new Error('EMAIL_CONFIG_INCOMPLETE');
  }

  const transport = createTransport({
    host: config.smtp_host,
    port: config.smtp_port ?? 587,
    secure: (config.smtp_port ?? 587) === 465,
    ...(config.smtp_user && config.smtp_password
      ? { auth: { user: config.smtp_user, pass: config.smtp_password } }
      : {}),
  });

  return {
    type: 'smtp',
    from: config.smtp_from_address,
    send: async (input) => {
      await transport.sendMail({
        from: config.smtp_from_address!,
        to: input.to,
        subject: input.subject,
        html: input.html,
      });
    },
  };
}

async function sendWithRetry(
  provider: EmailProvider,
  input: { to: string; subject: string; html: string },
  opts: { sleep: (ms: number) => Promise<void> },
): Promise<{ attempts: number }>
{
  const maxAttempts = 3;
  let attempt = 0;

  while (attempt < maxAttempts) {
    if (attempt > 0) {
      const backoffMs = 1000 * Math.pow(2, attempt - 1);
      await opts.sleep(backoffMs);
    }

    try {
      await provider.send(input);
      return { attempts: attempt + 1 };
    } catch (error) {
      attempt += 1;
      if (attempt >= maxAttempts) {
        throw error;
      }
    }
  }

  return { attempts: maxAttempts };
}

export function createNotificationService(deps: NotificationServiceDeps) {
  const sleep = deps.sleep ?? DEFAULT_SLEEP;
  const now = deps.now ?? (() => new Date());
  const baseUrl = deps.baseUrl ?? getBaseUrl();
  const providerFactory = deps.emailProviderFactory ?? ((tenantId: string) => resolveEmailProvider(deps.pool, tenantId));

  async function getPreferences(tenantId: string, userId: string): Promise<NotificationPreferences> {
    return getOrCreateNotificationPreferences(deps.pool, tenantId, userId);
  }

  async function updatePreferences(
    tenantId: string,
    userId: string,
    updates: NotificationPreferencesUpdate,
  ): Promise<NotificationPreferences> {
    return updateNotificationPreferences(deps.pool, tenantId, userId, updates);
  }

  async function sendNotification(input: {
    tenantId: string;
    userId: string;
    eventType: string;
    preferenceKey?: NotificationPreferenceKey;
    title: string;
    detail: string;
    actionUrl: string;
  }): Promise<{ status: 'sent' | 'failed' | 'throttled' | 'skipped'; log?: NotificationLogEntry }>
  {
    const { tenantId, userId } = input;
    const recipient = await getUserEmail(deps.pool, tenantId, userId);
    if (!recipient) {
      throw new Error('USER_NOT_FOUND');
    }

    const prefs = await getOrCreateNotificationPreferences(deps.pool, tenantId, userId);
    if (input.preferenceKey && prefs[input.preferenceKey] === false) {
      return { status: 'skipped' };
    }

    const provider = await providerFactory(tenantId);
    const config = await getTenantEmailConfig(deps.pool, tenantId);
    const throttle = Math.max(config?.throttle_per_hour ?? 20, 1);

    const windowStart = new Date(now().getTime() - 60 * 60 * 1000).toISOString();
    const sentCount = await countSentNotifications(deps.pool, tenantId, userId, windowStart);

    const branding = await getTenantBranding(deps.pool, tenantId);

    const token = input.preferenceKey ? randomUUID() : null;
    if (token && input.preferenceKey) {
      await createUnsubscribeToken(deps.pool, tenantId, userId, input.preferenceKey, token);
    }

    const unsubscribeUrl = token
      ? `${baseUrl}/notifications/unsubscribe?token=${encodeURIComponent(token)}&tenant=${tenantId}`
      : `${baseUrl}/notifications/preferences`;

    const html = renderNotificationTemplate({
      tenantName: branding.name,
      logoUrl: branding.logoUrl,
      title: input.title,
      detail: input.detail,
      actionUrl: input.actionUrl,
      unsubscribeUrl,
    });

    if (sentCount >= throttle) {
      const digestAt = endOfHour(now()).toISOString();
      const log = await insertNotificationLog(deps.pool, tenantId, {
        user_id: userId,
        event_type: input.eventType,
        status: 'throttled',
        subject: input.title,
        body_html: html,
        provider_type: provider.type,
        attempts: 0,
        digest_batch_at: digestAt,
      });
      return { status: 'throttled', log };
    }

    try {
      const result = await sendWithRetry(
        provider,
        { to: recipient.email, subject: input.title, html },
        { sleep },
      );

      const log = await insertNotificationLog(deps.pool, tenantId, {
        user_id: userId,
        event_type: input.eventType,
        status: 'sent',
        subject: input.title,
        body_html: html,
        provider_type: provider.type,
        attempts: result.attempts,
        sent_at: now().toISOString(),
      });

      return { status: 'sent', log };
    } catch (error) {
      const log = await insertNotificationLog(deps.pool, tenantId, {
        user_id: userId,
        event_type: input.eventType,
        status: 'failed',
        subject: input.title,
        body_html: html,
        provider_type: provider.type,
        attempts: 3,
        error_message: error instanceof Error ? error.message : 'unknown_error',
      });
      return { status: 'failed', log };
    }
  }

  async function sendTestEmail(tenantId: string, userId: string) {
    return sendNotification({
      tenantId,
      userId,
      eventType: 'test',
      preferenceKey: 'alert_critical',
      title: 'Email de prueba',
      detail: 'Esta es una notificacion de prueba enviada desde IT Agents Platform.',
      actionUrl: `${baseUrl}/dashboard`,
    });
  }

  async function listLogs(tenantId: string, filters: { status?: NotificationLogEntry['status']; limit?: number; offset?: number }) {
    return listNotificationLogs(deps.pool, tenantId, filters);
  }

  async function unsubscribe(tenantId: string, token: string): Promise<{ preference_key: string } | null> {
    const result = await consumeUnsubscribeToken(deps.pool, tenantId, token);
    if (!result) return null;

    await disableNotificationPreference(deps.pool, tenantId, result.user_id, result.preference_key);

    return { preference_key: result.preference_key };
  }

  async function sendHourlyDigest(tenantId: string, nowOverride?: Date): Promise<void> {
    const timestamp = (nowOverride ?? now()).toISOString();
    const rows = await listThrottledNotificationsForDigest(deps.pool, tenantId, timestamp);
    if (rows.length === 0) return;

    const byUser = new Map<string, NotificationLogEntry[]>();
    for (const row of rows) {
      const list = byUser.get(row.user_id) ?? [];
      list.push(row);
      byUser.set(row.user_id, list);
    }

    for (const [userId, logs] of byUser.entries()) {
      const recipient = await getUserEmail(deps.pool, tenantId, userId);
      if (!recipient) continue;

      const provider = await providerFactory(tenantId);
      const summary = await buildDigestSummary(tenantId, 'daily');
      const branding = await getTenantBranding(deps.pool, tenantId);
      const html = renderDigestTemplate({
        tenantName: branding.name,
        title: 'Resumen horario de notificaciones',
        summary,
        actionUrl: `${baseUrl}/dashboard`,
        unsubscribeUrl: `${baseUrl}/notifications/preferences`,
      });

      try {
        await sendWithRetry(provider, { to: recipient.email, subject: 'Resumen horario de notificaciones', html }, { sleep });
        await insertNotificationLog(deps.pool, tenantId, {
          user_id: userId,
          event_type: 'digest_hourly',
          status: 'sent',
          subject: 'Resumen horario de notificaciones',
          body_html: html,
          provider_type: provider.type,
          attempts: 1,
          sent_at: now().toISOString(),
        });
        await markDigestNotificationsSent(deps.pool, tenantId, logs.map((l) => l.id), now().toISOString());
      } catch (error) {
        await insertNotificationLog(deps.pool, tenantId, {
          user_id: userId,
          event_type: 'digest_hourly',
          status: 'failed',
          subject: 'Resumen horario de notificaciones',
          body_html: html,
          provider_type: provider.type,
          attempts: 3,
          error_message: error instanceof Error ? error.message : 'unknown_error',
        });
      }
    }
  }

  async function buildDigestSummary(tenantId: string, period: NotificationDigestFrequency): Promise<NotificationDigestSummary> {
    const nowDate = now();
    const start = new Date(nowDate);
    if (period === 'weekly') {
      start.setDate(start.getDate() - 7);
    } else {
      start.setDate(start.getDate() - 1);
    }

    return withTenantContext(deps.pool, tenantId, async (client) => {
      const alerts = await client.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM alerts WHERE tenant_id = $1 AND status = 'active'",
        [tenantId],
      );
      const approvals = await client.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM approval_requests WHERE tenant_id = $1 AND status = 'pending'",
        [tenantId],
      );
      const offline = await client.query<{ total: number }>(
        "SELECT COUNT(*)::int AS total FROM agents WHERE tenant_id = $1 AND status = 'offline'",
        [tenantId],
      );
      const aiRows = await client.query<{ decision_type: string; total: number }>(
        `SELECT decision_type, COUNT(*)::int AS total
         FROM ai_decision_log
         WHERE tenant_id = $1 AND timestamp >= $2
         GROUP BY decision_type`,
        [tenantId, start.toISOString()],
      );

      const byType: Record<string, number> = {};
      let aiTotal = 0;
      for (const row of aiRows.rows) {
        byType[row.decision_type] = row.total;
        aiTotal += row.total;
      }

      return {
        alerts_active: alerts.rows[0]?.total ?? 0,
        approvals_pending: approvals.rows[0]?.total ?? 0,
        agents_offline: offline.rows[0]?.total ?? 0,
        ai_actions: {
          total: aiTotal,
          by_type: byType,
        },
      };
    });
  }

  async function buildPeriodicDigest(
    tenantId: string,
    period: NotificationDigestFrequency,
  ): Promise<NotificationDigest> {
    const summary = await buildDigestSummary(tenantId, period);
    const nowDate = now();
    const from = new Date(nowDate);
    if (period === 'weekly') {
      from.setDate(from.getDate() - 7);
    } else {
      from.setDate(from.getDate() - 1);
    }

    return {
      period,
      range: { from: from.toISOString(), to: nowDate.toISOString() },
      summary,
    };
  }

  return {
    getPreferences,
    updatePreferences,
    sendNotification,
    sendTestEmail,
    listLogs,
    unsubscribe,
    sendHourlyDigest,
    buildPeriodicDigest,
    buildDigestSummary,
  };
}
