import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import type { MetricsBatch } from '@it-agents/shared';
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
import { RateLimitService } from '../../services/rate-limits/rate-limit-service.js';
import { handleHeartbeatMessage } from '../../listeners/heartbeat-listener.js';
import { handleResultMessage } from '../../handlers/command-result-handler.js';
import { MetricsIngestionService } from '../../services/metrics/metrics-ingestion-service.js';
import { validateMetricsBatch } from '../../services/metrics/metrics-validator.js';
import { bulkInsertMetrics } from '../../repositories/metrics-repository.js';
import { MetricsCollector } from '../../observability/metrics-collector.js';

function buildHeartbeat(agentId: string, tenantId: string) {
  return {
    agent_id: agentId,
    tenant_id: tenantId,
    timestamp: new Date().toISOString(),
    metrics: {
      cpu_percent: 10,
      memory_percent: 12.5,
      disk_percent: 40.0,
      network_bytes: 555000,
      uptime_seconds: 120,
    },
  };
}

function buildMetricsBatch(agentId: string, tenantId: string): MetricsBatch {
  const now = new Date().toISOString();
  return {
    agent_id: agentId,
    tenant_id: tenantId,
    collected_at: now,
    samples: [
      {
        agent_id: agentId,
        tenant_id: tenantId,
        name: 'cpu.usage_percent',
        value: 42,
        unit: '%',
        timestamp: now,
        source: 'native',
      },
    ],
  };
}

describeIfDb('HIST-070: rate limiting y proteccion anti-abuse', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Rate Limit Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Rate Limit Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await pool.query('DELETE FROM rate_limit_events WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    await pool.query('DELETE FROM rate_limit_alerts WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('tenant_limits guarda defaults de rate limiting y permite overrides', async () => {
    const { rows } = await pool.query<{
      max_api_requests_per_minute: number;
      max_service_bus_messages_per_minute: number;
      max_heartbeats_per_minute: number;
      max_metric_batches_per_minute: number;
      max_command_results_per_minute: number;
    }>('SELECT max_api_requests_per_minute, max_service_bus_messages_per_minute, max_heartbeats_per_minute, max_metric_batches_per_minute, max_command_results_per_minute FROM tenant_limits WHERE tenant_id = $1', [INTEG_TENANT_A]);

    expect(rows[0]).toMatchObject({
      max_api_requests_per_minute: 1000,
      max_service_bus_messages_per_minute: 5000,
      max_heartbeats_per_minute: 3,
      max_metric_batches_per_minute: 10,
      max_command_results_per_minute: 20,
    });

    await pool.query(
      'UPDATE tenant_limits SET max_api_requests_per_minute = 2 WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    const { rows: updated } = await pool.query<{ max_api_requests_per_minute: number }>(
      'SELECT max_api_requests_per_minute FROM tenant_limits WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    expect(updated[0].max_api_requests_per_minute).toBe(2);
  });

  it('API: rate limiting por tenant responde 429 con Retry-After', async () => {
    await pool.query(
      'UPDATE tenant_limits SET max_api_requests_per_minute = 2 WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    const res1 = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(res1.status).toBe(200);

    const res2 = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(res2.status).toBe(200);

    const res3 = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res3.status).toBe(429);
    expect(res3.headers['retry-after']).toBeDefined();
    expect(res3.body.error.code).toBe('RATE_LIMITED');
  });

  it('Sliding window: permite requests despues de la ventana', async () => {
    await pool.query(
      'UPDATE tenant_limits SET max_api_requests_per_minute = 2 WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    const now = new Date('2026-02-23T10:00:00Z');
    const timeline = [
      new Date(now.getTime()),
      new Date(now.getTime() + 20_000),
      new Date(now.getTime() + 70_000),
    ];

    const rateLimiter = new RateLimitService({
      pool,
      logger: silentLogger,
      now: () => timeline.shift() ?? new Date(),
    });

    const first = await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    const second = await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    const third = await rateLimiter.checkApiLimit(INTEG_TENANT_A);

    expect(first.allowed).toBe(true);
    expect(second.allowed).toBe(true);
    expect(third.allowed).toBe(true);
  });

  it('Service Bus: rate limit por agent en heartbeats descarta con warning', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await pool.query(
      `UPDATE tenant_limits
       SET max_service_bus_messages_per_minute = 100,
           max_heartbeats_per_minute = 2
       WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const rateLimiter = new RateLimitService({ pool, logger });

    const heartbeat = buildHeartbeat(agent.id, INTEG_TENANT_A);

    const first = await handleHeartbeatMessage(heartbeat, { pool, logger, rateLimiter });
    const second = await handleHeartbeatMessage(heartbeat, { pool, logger, rateLimiter });
    const third = await handleHeartbeatMessage(heartbeat, { pool, logger, rateLimiter });

    expect(first.processed).toBe(true);
    expect(second.processed).toBe(true);
    expect(third.processed).toBe(false);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('Service Bus: rate limit por agent en command results descarta con warning', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await pool.query(
      `UPDATE tenant_limits
       SET max_service_bus_messages_per_minute = 100,
           max_command_results_per_minute = 2
       WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    const commandIds: string[] = [];
    for (let i = 0; i < 3; i++) {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO commands (tenant_id, agent_id, command, status)
         VALUES ($1, $2, $3, 'sent')
         RETURNING id`,
        [INTEG_TENANT_A, agent.id, `cmd-${i}`],
      );
      commandIds.push(rows[0].id);
    }

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const rateLimiter = new RateLimitService({ pool, logger });

    const results = [];
    for (const id of commandIds) {
      results.push(await handleResultMessage({
        body: {
          command_id: id,
          agent_id: agent.id,
          status: 'success',
          output: 'ok',
          exit_code: 0,
          started_at: '2026-02-23T10:00:00Z',
          completed_at: '2026-02-23T10:00:01Z',
          duration_ms: 1000,
        },
      }, {
        pool,
        logger,
        rateLimiter,
      }));
    }

    expect(results.filter((r) => r.processed).length).toBe(2);
    expect(results.find((r) => r.processed === false)?.reason).toBe('rate_limited');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('Rate limiting por agent para metric batches', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    await pool.query(
      `UPDATE tenant_limits
       SET max_metric_batches_per_minute = 2
       WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    const rateLimiter = new RateLimitService({ pool, logger });

    const service = new MetricsIngestionService(
      {
        validator: {
          validate: (batch) => validateMetricsBatch(batch, {
            agentExists: async (agentId, tenantId) => {
              const { rowCount } = await pool.query(
                'SELECT 1 FROM agents WHERE id = $1 AND tenant_id = $2',
                [agentId, tenantId],
              );
              return (rowCount ?? 0) > 0;
            },
          }),
        },
        repository: {
          bulkInsert: (tenantId, rows) => bulkInsertMetrics(pool, tenantId, rows),
        },
        logger,
        rateLimiter,
      },
    );

    const batches = [
      buildMetricsBatch(agent.id, INTEG_TENANT_A),
      buildMetricsBatch(agent.id, INTEG_TENANT_A),
      buildMetricsBatch(agent.id, INTEG_TENANT_A),
    ];
    for (const batch of batches) {
      await service.ingest(batch);
    }

    expect(logger.warn).toHaveBeenCalled();
  });

  it('Alerta interna cuando se alcanza 80% del limite', async () => {
    await pool.query(
      'UPDATE tenant_limits SET max_api_requests_per_minute = 5 WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    const notify = vi.fn();
    const rateLimiter = new RateLimitService({
      pool,
      logger: silentLogger,
      notifyThreshold: notify,
    });

    await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    await rateLimiter.checkApiLimit(INTEG_TENANT_A); // 80% of 5

    expect(notify).toHaveBeenCalled();
  });

  it('API admin: GET /tenants/:id/usage devuelve consumo y limites', async () => {
    await pool.query(
      'UPDATE tenant_limits SET max_api_requests_per_minute = 10 WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    const rateLimiter = new RateLimitService({ pool, logger: silentLogger });
    await rateLimiter.checkApiLimit(INTEG_TENANT_A);
    await rateLimiter.checkServiceBusLimit(INTEG_TENANT_A);

    await pool.query(
      `INSERT INTO tenant_storage_usage (tenant_id, storage_mb_used)
       VALUES ($1, 256)
       ON CONFLICT (tenant_id) DO UPDATE SET storage_mb_used = EXCLUDED.storage_mb_used`,
      [INTEG_TENANT_A],
    );

    const res = await request(app)
      .get(`/tenants/${INTEG_TENANT_A}/usage`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .set('X-User-Role', 'admin');

    expect(res.status).toBe(200);
    expect(res.body.data.tenant_id).toBe(INTEG_TENANT_A);
    expect(res.body.data.usage.api_requests_last_hour).toBeGreaterThanOrEqual(1);
    expect(res.body.data.usage.service_bus_messages_last_hour).toBeGreaterThanOrEqual(1);
    expect(res.body.data.usage.storage_mb_used).toBe(256);
    expect(res.body.data.limits.max_api_requests_per_minute).toBe(10);
  });

  it('Observabilidad: expone metricas rate_limit_hits y rate_limit_tenant_id', async () => {
    const collector = new MetricsCollector();
    collector.recordRateLimitHit('tenant-test', 'api');

    const metrics = collector.getMetrics();
    expect(metrics).toContain('rate_limit_hits');
    expect(metrics).toContain('rate_limit_tenant_id');
  });
});
