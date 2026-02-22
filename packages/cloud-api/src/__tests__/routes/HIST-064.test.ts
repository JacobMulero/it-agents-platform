import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { createHmac } from 'node:crypto';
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
import { createWebhookDispatcher } from '../../services/webhooks/webhook-dispatcher.js';

async function cleanupWebhooks(pool: pg.Pool, tenantId: string): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query('DELETE FROM webhook_deliveries WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM webhooks WHERE tenant_id = $1', [tenantId]);
  });
}

describeIfDb('HIST-064: webhooks genericos', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Webhook Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Webhook Tenant B' });
  });

  beforeEach(async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' })));
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupWebhooks(pool, INTEG_TENANT_A);
    await cleanupWebhooks(pool, INTEG_TENANT_B);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('API CRUD: POST/GET/PUT/DELETE /webhooks con campos requeridos', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/tenant-a',
        secret: 'secret-123',
        events: ['alert.fired', 'incident.created'],
        enabled: true,
        description: 'Webhook principal',
        headers: { 'X-Test': 'yes' },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.url).toBe('https://hooks.example.test/tenant-a');
    expect(createRes.body.data.events).toEqual(['alert.fired', 'incident.created']);
    expect(createRes.body.data.enabled).toBe(true);
    expect(createRes.body.data.description).toBe('Webhook principal');
    expect(createRes.body.data.headers).toMatchObject({ 'X-Test': 'yes' });

    const webhookId = createRes.body.data.id;

    const listRes = await request(app)
      .get('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const updateRes = await request(app)
      .put(`/webhooks/${webhookId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ enabled: false, description: 'Actualizado' });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.enabled).toBe(false);
    expect(updateRes.body.data.description).toBe('Actualizado');

    const deleteRes = await request(app)
      .delete(`/webhooks/${webhookId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(deleteRes.status).toBe(204);

    const getRes = await request(app)
      .get(`/webhooks/${webhookId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(getRes.status).toBe(404);
  });

  it('Eventos disponibles: rechaza event_type no soportado', async () => {
    const res = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/invalid',
        secret: 'secret-123',
        events: ['invalid.event'],
      });

    expect(res.status).toBe(400);
  });

  it('Payload JSON estandar incluye event_type, timestamp, tenant_id y data', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/payload',
        secret: 'secret-456',
        events: ['command.completed'],
      });

    const webhookId = createRes.body.data.id;

    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () => 'ok',
    }));

    const dispatcher = createWebhookDispatcher({
      pool,
      logger: silentLogger,
      fetchFn: fetchMock,
      sleep: async () => {},
      now: () => new Date('2026-02-22T10:00:00Z'),
    });

    await dispatcher.dispatchTestWebhook(INTEG_TENANT_A, webhookId);

    const { rows } = await pool.query<{ request_payload: any }>(
      'SELECT request_payload FROM webhook_deliveries WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 1',
      [INTEG_TENANT_A],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].request_payload).toMatchObject({
      event_type: 'webhook.test',
      tenant_id: INTEG_TENANT_A,
      data: expect.any(Object),
    });
    expect(rows[0].request_payload.timestamp).toBe('2026-02-22T10:00:00.000Z');
  });

  it('Firma HMAC-SHA256 en header X-Webhook-Signature', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/signature',
        secret: 'secret-hmac',
        events: ['incident.created'],
      });

    const webhookId = createRes.body.data.id;

    let capturedPayload = '';
    let capturedSignature = '';

    const fetchMock = vi.fn(async (_url, init) => {
      capturedPayload = (init?.body as string) ?? '';
      const headers = init?.headers as Record<string, string>;
      capturedSignature = headers['X-Webhook-Signature'];
      return { ok: true, status: 200, text: async () => 'ok' };
    });

    const dispatcher = createWebhookDispatcher({
      pool,
      logger: silentLogger,
      fetchFn: fetchMock,
      sleep: async () => {},
      now: () => new Date('2026-02-22T10:00:00Z'),
    });

    await dispatcher.dispatchTestWebhook(INTEG_TENANT_A, webhookId);

    const expected = createHmac('sha256', 'secret-hmac').update(capturedPayload).digest('hex');
    expect(capturedSignature).toBe(expected);
  });

  it('Retry con exponential backoff: 3 reintentos (1s, 4s, 16s)', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/retry',
        secret: 'secret-retry',
        events: ['incident.resolved'],
      });

    const webhookId = createRes.body.data.id;

    const sleepMock = vi.fn(async () => {});
    const fetchMock = vi.fn(async () => ({ ok: false, status: 500, text: async () => 'fail' }));

    const dispatcher = createWebhookDispatcher({
      pool,
      logger: silentLogger,
      fetchFn: fetchMock,
      sleep: sleepMock,
      now: () => new Date('2026-02-22T10:00:00Z'),
    });

    await dispatcher.dispatchTestWebhook(INTEG_TENANT_A, webhookId);

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(sleepMock).toHaveBeenNthCalledWith(1, 1000);
    expect(sleepMock).toHaveBeenNthCalledWith(2, 4000);
    expect(sleepMock).toHaveBeenNthCalledWith(3, 16000);
  });

  it('Log de entregas: GET /webhooks/:id/deliveries devuelve campos requeridos', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/logs',
        secret: 'secret-log',
        events: ['approval.requested'],
      });

    const webhookId = createRes.body.data.id;

    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, text: async () => 'ok' }));
    const dispatcher = createWebhookDispatcher({
      pool,
      logger: silentLogger,
      fetchFn: fetchMock,
      sleep: async () => {},
      now: () => new Date('2026-02-22T10:00:00Z'),
    });

    await dispatcher.dispatchTestWebhook(INTEG_TENANT_A, webhookId);

    const listRes = await request(app)
      .get(`/webhooks/${webhookId}/deliveries`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    const entry = listRes.body.data[0];
    expect(entry).toMatchObject({
      event_type: 'webhook.test',
      status_code: 200,
      success: true,
    });
    expect(entry.response_time_ms).toBeGreaterThanOrEqual(0);
    expect(entry.request_payload).toBeDefined();
    expect(entry.response_body).toBeDefined();
  });

  it('POST /webhooks/:id/test envia evento de prueba y registra entrega', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/test',
        secret: 'secret-test',
        events: ['approval.decided'],
      });

    const webhookId = createRes.body.data.id;

    const testRes = await request(app)
      .post(`/webhooks/${webhookId}/test`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(testRes.status).toBe(200);
    expect(testRes.body.data.status).toBe('sent');

    const { rows } = await pool.query<{ id: string }>(
      'SELECT id FROM webhook_deliveries WHERE tenant_id = $1 AND webhook_id = $2',
      [INTEG_TENANT_A, webhookId],
    );

    expect(rows.length).toBeGreaterThan(0);
  });

  it('Filtros opcionales: agent_id y severity se almacenan en el webhook', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/filters',
        secret: 'secret-filters',
        events: ['alert.fired'],
        agent_id: agent.id,
        severity: 2,
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.agent_id).toBe(agent.id);
    expect(createRes.body.data.severity).toBe(2);
  });

  it('RLS: cada tenant solo puede gestionar sus propios webhooks', async () => {
    const createRes = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/rls',
        secret: 'secret-rls',
        events: ['agent.online'],
      });

    const webhookId = createRes.body.data.id;

    const getOther = await request(app)
      .get(`/webhooks/${webhookId}`)
      .set('X-Tenant-Id', INTEG_TENANT_B);

    expect(getOther.status).toBe(404);

    const listOther = await request(app)
      .get('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_B);

    expect(listOther.status).toBe(200);
    expect(listOther.body.data).toHaveLength(0);
  });

  it('Maximo 10 webhooks por tenant', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await request(app)
        .post('/webhooks')
        .set('X-Tenant-Id', INTEG_TENANT_A)
        .send({
          url: `https://hooks.example.test/limit-${i}`,
          secret: `secret-${i}`,
          events: ['agent.offline'],
        });
      expect(res.status).toBe(201);
    }

    const overflow = await request(app)
      .post('/webhooks')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        url: 'https://hooks.example.test/limit-over',
        secret: 'secret-over',
        events: ['agent.offline'],
      });

    expect(overflow.status).toBe(409);
  });
});
