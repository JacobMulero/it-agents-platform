import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import {
  setupIntegrationDb,
  seedTenant,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { createPushNotificationService } from '../../services/notifications/push-notification-service.js';

interface SeededUser {
  id: string;
  email: string;
  entra_id: string;
}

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

async function cleanupPushData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM user_push_subscriptions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM user_notification_preferences WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

describeIfDb('HIST-069: dashboard movil (push + preferencias)', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Push Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Push Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupPushData(pool, INTEG_TENANT_A);
    await cleanupPushData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Configuracion push por usuario: GET/PUT /users/me/notification-preferences incluye push_enabled', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'push-prefs@tenant-a.test');

    const getRes = await request(app)
      .get('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data.push_enabled).toBe(false);

    const putRes = await request(app)
      .put('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({ push_enabled: true, alert_critical: true, approval_pending: true, agent_offline: true });

    expect(putRes.status).toBe(200);
    expect(putRes.body.data.push_enabled).toBe(true);
  });

  it('Push subscription: POST/GET /users/me/push-subscriptions registra el endpoint del usuario', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'push-sub@tenant-a.test');

    const subscription = {
      endpoint: 'https://push.test/endpoint/1',
      keys: { p256dh: 'p256-test', auth: 'auth-test' },
    };

    const postRes = await request(app)
      .post('/users/me/push-subscriptions')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send(subscription);

    expect(postRes.status).toBe(201);
    expect(postRes.body.data.endpoint).toBe(subscription.endpoint);

    const getRes = await request(app)
      .get('/users/me/push-subscriptions')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id);

    expect(getRes.status).toBe(200);
    expect(getRes.body.data).toHaveLength(1);
    expect(getRes.body.data[0].endpoint).toBe(subscription.endpoint);
  });

  it('Push notifications soportan alertas criticas, approvals pendientes y agents offline', async () => {
    const user = await seedUser(pool, INTEG_TENANT_A, 'push-send@tenant-a.test');

    await request(app)
      .put('/users/me/notification-preferences')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({ push_enabled: true, alert_critical: true, approval_pending: true, agent_offline: true });

    await request(app)
      .post('/users/me/push-subscriptions')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Id', user.id)
      .send({ endpoint: 'https://push.test/endpoint/2', keys: { p256dh: 'p256', auth: 'auth' } });

    const sendMock = vi.fn(async () => {});
    const pushService = createPushNotificationService({
      pool,
      logger: silentLogger,
      sender: sendMock,
      vapidPublicKey: 'public',
      vapidPrivateKey: 'private',
      subject: 'mailto:dev@test.local',
    });

    const alertResult = await pushService.sendPushNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'alert_critical',
      preferenceKey: 'alert_critical',
      title: 'Alerta critica',
      body: 'CPU 95%',
    });

    const approvalResult = await pushService.sendPushNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'approval_pending',
      preferenceKey: 'approval_pending',
      title: 'Approval pendiente',
      body: 'Accion requiere aprobacion',
    });

    const agentResult = await pushService.sendPushNotification({
      tenantId: INTEG_TENANT_A,
      userId: user.id,
      eventType: 'agent_offline',
      preferenceKey: 'agent_offline',
      title: 'Agent offline',
      body: 'srv-01 sin conexion',
    });

    expect(alertResult.status).toBe('sent');
    expect(approvalResult.status).toBe('sent');
    expect(agentResult.status).toBe('sent');
    expect(sendMock).toHaveBeenCalledTimes(3);
  });
});
