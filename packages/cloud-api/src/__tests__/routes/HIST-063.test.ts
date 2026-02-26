import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { createNotificationService, renderNotificationTemplate, type EmailProvider } from '../../services/notifications/notification-service.js';
import { getTenantEmailConfig } from '../../repositories/notification-repository.js';

type SeededUser = { id: string; email: string; entra_id: string };

async function seedUser(pool: pg.Pool, tenantId: string, email: string): Promise<SeededUser> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<SeededUser>(
      `INSERT INTO users (tenant_id, entra_id, email, display_name, role)
       VALUES ($1, $2, $3, $4, 'operator')
       RETURNING id, email, entra_id`,
      [tenantId, `entra-${email}`, email, email.split('@')[0]],
    );
    return rows[0];
  });
}

async function seedEmailConfig(pool: pg.Pool, tenantId: string, overrides: Partial<{ provider: string; throttle: number }> = {}): Promise<void> {
  const provider = overrides.provider ?? 'smtp';
  const throttle = overrides.throttle ?? 20;
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `INSERT INTO tenant_email_configs
        (tenant_id, provider_type, smtp_host, smtp_port, smtp_user, smtp_password, smtp_from_address,
         azure_connection_string, azure_from_address, throttle_per_hour)
       VALUES ($1, $2, 'smtp.test.local', 587, 'user', 'pass', 'noreply@test.local',
               'Endpoint=sb://test/;AccessKey=abc', 'noreply@azure.local', $3)
       ON CONFLICT (tenant_id) DO UPDATE
       SET provider_type = EXCLUDED.provider_type,
           smtp_host = EXCLUDED.smtp_host,
           smtp_port = EXCLUDED.smtp_port,
           smtp_user = EXCLUDED.smtp_user,
           smtp_password = EXCLUDED.smtp_password,
           smtp_from_address = EXCLUDED.smtp_from_address,
           azure_connection_string = EXCLUDED.azure_connection_string,
           azure_from_address = EXCLUDED.azure_from_address,
           throttle_per_hour = EXCLUDED.throttle_per_hour`,
      [tenantId, provider, throttle],
    );
  });
}

async function cleanupNotificationData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM notification_unsubscribe_tokens WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM notifications_log WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM user_notification_preferences WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM tenant_email_configs WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

describeIfDb('HIST-063: notificaciones por email', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Email Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Email Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupNotificationData(pool, INTEG_TENANT_A);
    await cleanupNotificationData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Configuracion por usuario: GET/PUT /users/me/notification-preferences', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'prefs@tenant-a.test');

    const getRes = await request(app)
      .get('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data).toMatchObject({
      alert_critical: true,
      alert_warning: false,
      approval_pending: true,
      agent_offline: true,
      diagnostic_completed: true,
      self_healing_executed: true,
      digest_enabled: false,
      digest_frequency: 'daily',
    });

    const putRes = await request(app)
      .put('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({
        alert_critical: false,
        alert_warning: true,
        approval_pending: false,
        agent_offline: true,
        diagnostic_completed: false,
        self_healing_executed: true,
        digest_enabled: true,
        digest_frequency: 'weekly',
      });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.alert_warning).toBe(true);
    expect(putRes.body.data.digest_frequency).toBe('weekly');

    const getRes2 = await request(app)
      .get('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id);

    expect(getRes2.status).toBe(200);
    expect(getRes2.body.data.alert_critical).toBe(false);
    expect(getRes2.body.data.digest_enabled).toBe(true);
  });

  it('Templates de email HTML responsive incluyen logo, titulo, detalle, link y unsubscribe', () => {
    const html = renderNotificationTemplate({
      tenantName: 'Tenant A',
      logoUrl: 'https://cdn.test/logo.png',
      title: 'Alerta critica',
      detail: 'CPU al 95%',
      actionUrl: 'https://dashboard.test/alerts/1',
      unsubscribeUrl: 'https://api.test/notifications/unsubscribe?token=abc',
    });

    expect(html).toContain('logo.png');
    expect(html).toContain('Alerta critica');
    expect(html).toContain('CPU al 95%');
    expect(html).toContain('dashboard.test/alerts/1');
    expect(html).toContain('unsubscribe');
  });

  it('Throttling por usuario: max N emails/hora y digest al final de la hora', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'throttle@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A, { throttle: 1 });

    const sendMock = vi.fn(async () => {});
    const service = createNotificationService({
      pool,
      logger: silentLogger,
      baseUrl: 'http://localhost:3001',
      now: () => new Date('2026-02-22T10:10:00Z'),
      sleep: async () => {},
      emailProviderFactory: async () => ({
        type: 'smtp',
        from: 'noreply@test.local',
        send: sendMock,
      }),
    });

    const first = await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'alert_critical',
      preferenceKey: 'alert_critical',
      title: 'Alerta critica',
      detail: 'CPU al 95%',
      actionUrl: 'https://dashboard.test/alerts/1',
    });

    const second = await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'alert_critical',
      preferenceKey: 'alert_critical',
      title: 'Otra alerta',
      detail: 'Memoria al 90%',
      actionUrl: 'https://dashboard.test/alerts/2',
    });

    expect(first.status).toBe('sent');
    expect(second.status).toBe('throttled');

    const { rows } = await pool.query<{ status: string; digest_batch_at: string | null }>(
      'SELECT status, digest_batch_at FROM notifications_log WHERE tenant_id = $1 AND user_id = $2 ORDER BY created_at',
      [INTEG_TENANT_A, user.id],
    );

    expect(rows.map((row) => row.status)).toEqual(['sent', 'throttled']);
    expect(rows[1].digest_batch_at).toBeTruthy();

    await service.sendHourlyDigest(INTEG_TENANT_A, new Date('2026-02-22T11:00:01Z'));

    const digestRows = await pool.query<{ event_type: string }>(
      "SELECT event_type FROM notifications_log WHERE tenant_id = $1 AND event_type = 'digest_hourly'",
      [INTEG_TENANT_A],
    );

    expect(digestRows.rows).toHaveLength(1);
  });

  it('Digest configurable diario/semanal resume alertas, approvals, agents offline y acciones IA', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'digest@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A);

    const now = new Date('2026-02-22T12:00:00Z');
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      const rule = await client.query<{ id: string }>(
        `INSERT INTO alert_rules (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
         VALUES ($1, $2, 'CPU High', 'cpu.usage', 'threshold', '{\"type\":\"threshold\",\"operator\":\">\",\"value\":90}'::jsonb, 60, 'critical', true)
         RETURNING id`,
        [INTEG_TENANT_A, agent.id],
      );

      await client.query(
        `INSERT INTO alerts (tenant_id, agent_id, rule_id, severity, metric_name, metric_value, threshold_value, message, fired_at, status)
         VALUES ($1, $2, $3, 'critical', 'cpu.usage', 95, 90, 'CPU high', $4, 'active')`,
        [INTEG_TENANT_A, agent.id, rule.rows[0].id, now.toISOString()],
      );

      await client.query(
        `INSERT INTO approval_requests (tenant_id, agent_id, action, status, timeout_at, created_at)
         VALUES ($1, $2, 'test', 'pending', $3, $4)`,
        [INTEG_TENANT_A, agent.id, new Date(now.getTime() + 3600000).toISOString(), now.toISOString()],
      );

      await client.query(
        `INSERT INTO ai_decision_log (tenant_id, agent_id, decision_type, prompt_sent, response_received, context)
         VALUES ($1, $2, 'diagnostic', 'prompt', 'response', '{}'::jsonb)`,
        [INTEG_TENANT_A, agent.id],
      );
    });

    const service = createNotificationService({
      pool,
      logger: silentLogger,
      now: () => now,
      sleep: async () => {},
      emailProviderFactory: async () => ({ type: 'smtp', from: 'noreply@test.local', send: async () => {} }),
    });

    const daily = await service.buildPeriodicDigest(INTEG_TENANT_A, 'daily');
    const weekly = await service.buildPeriodicDigest(INTEG_TENANT_A, 'weekly');

    expect(daily.summary.alerts_active).toBe(1);
    expect(daily.summary.approvals_pending).toBe(1);
    expect(daily.summary.agents_offline).toBe(1);
    expect(daily.summary.ai_actions.total).toBe(1);
    expect(weekly.period).toBe('weekly');
  });

  it('Integracion via Azure Communication Services o SMTP configurable por tenant', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'provider@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A, { provider: 'azure' });

    // Use a factory that resolves real config (to pick provider_type) but stubs the send
    const service = createNotificationService({
      pool,
      logger: silentLogger,
      now: () => new Date('2026-02-22T13:00:00Z'),
      sleep: async () => {},
      emailProviderFactory: async (tenantId: string): Promise<EmailProvider> => {
        const config = await getTenantEmailConfig(pool, tenantId);
        return {
          type: config?.provider_type ?? 'smtp',
          from: config?.azure_from_address ?? config?.smtp_from_address ?? 'noreply@test.local',
          send: async () => {},
        };
      },
    });

    await service.sendTestEmail(INTEG_TENANT_A, user.id);

    const { rows } = await pool.query<{ provider_type: string }>(
      "SELECT provider_type FROM notifications_log WHERE tenant_id = $1 AND event_type = 'test'",
      [INTEG_TENANT_A],
    );

    expect(rows[0]?.provider_type).toBe('azure');
  });

  it('API: POST /notifications/test envia email de prueba al usuario actual', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'test@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A);

    // Rebuild app with a stubbed email provider to avoid real SMTP connections
    const testApp = createApp(pool, {
      publishToServiceBus: createMockPublish(),
      logger: silentLogger,
      emailProviderFactory: async () => ({ type: 'smtp', from: 'noreply@test.local', send: async () => {} }),
    });

    const res = await request(testApp)
      .post('/notifications/test')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({});

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('sent');

    const { rows } = await pool.query<{ event_type: string }>(
      "SELECT event_type FROM notifications_log WHERE tenant_id = $1 AND event_type = 'test'",
      [INTEG_TENANT_A],
    );
    expect(rows).toHaveLength(1);
  });

  it('Retry con backoff exponencial si el envio falla (3 intentos)', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'retry@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A);

    const sendMock = vi
      .fn()
      .mockRejectedValueOnce(new Error('fail-1'))
      .mockRejectedValueOnce(new Error('fail-2'))
      .mockResolvedValueOnce(undefined);
    const sleepMock = vi.fn(async () => {});

    const service = createNotificationService({
      pool,
      logger: silentLogger,
      sleep: sleepMock,
      now: () => new Date('2026-02-22T14:00:00Z'),
      emailProviderFactory: async () => ({
        type: 'smtp',
        from: 'noreply@test.local',
        send: sendMock,
      }),
    });

    const result = await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'alert_critical',
      preferenceKey: 'alert_critical',
      title: 'Retry test',
      detail: 'detalle',
      actionUrl: 'https://dashboard.test',
    });

    expect(result.status).toBe('sent');
    expect(sendMock).toHaveBeenCalledTimes(3);
    expect(sleepMock).toHaveBeenNthCalledWith(1, 1000);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 2000);
  });

  it('Log de notificaciones enviadas: GET /notifications/log con status', async () => {
    const userA = await seedUser(pool, INTEG_TENANT_A, 'log@tenant-a.test');
    const userB = await seedUser(pool, INTEG_TENANT_B, 'log@tenant-b.test');
    await seedEmailConfig(pool, INTEG_TENANT_A);
    await seedEmailConfig(pool, INTEG_TENANT_B);

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO notifications_log (tenant_id, user_id, event_type, status, subject, body_html, provider_type)
         VALUES ($1, $2, 'alert_critical', 'sent', 'ok', '<p>ok</p>', 'smtp'),
                ($1, $2, 'alert_warning', 'throttled', 'throttle', '<p>t</p>', 'smtp')`,
        [INTEG_TENANT_A, userA.id],
      );
    });

    await withTenantContext(pool, INTEG_TENANT_B, async (client) => {
      await client.query(
        `INSERT INTO notifications_log (tenant_id, user_id, event_type, status, subject, body_html, provider_type)
         VALUES ($1, $2, 'alert_critical', 'sent', 'ok', '<p>ok</p>', 'smtp')`,
        [INTEG_TENANT_B, userB.id],
      );
    });

    const res = await request(app)
      .get('/notifications/log?status=sent')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].status).toBe('sent');
  });

  it('Unsubscribe link funcional: desactiva la preferencia correspondiente', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'unsub@tenant-a.test');
    await seedEmailConfig(pool, INTEG_TENANT_A);

    const service = createNotificationService({
      pool,
      logger: silentLogger,
      now: () => new Date('2026-02-22T15:00:00Z'),
      sleep: async () => {},
      emailProviderFactory: async () => ({ type: 'smtp', from: 'noreply@test.local', send: async () => {} }),
    });

    await service.sendNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'alert_critical',
      preferenceKey: 'alert_critical',
      title: 'Alerta',
      detail: 'Detalle',
      actionUrl: 'https://dashboard.test',
    });

    const tokenRow = await pool.query<{ token: string }>(
      'SELECT token FROM notification_unsubscribe_tokens WHERE tenant_id = $1 AND user_id = $2',
      [INTEG_TENANT_A, user.id],
    );
    const token = tokenRow.rows[0]?.token;

    const res = await request(app)
      .get(`/notifications/unsubscribe?token=${encodeURIComponent(token)}&tenant=${INTEG_TENANT_A}`);

    expect(res.status).toBe(200);

    const prefs = await request(app)
      .get('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id);

    expect(prefs.body.data.alert_critical).toBe(false);
  });
});
