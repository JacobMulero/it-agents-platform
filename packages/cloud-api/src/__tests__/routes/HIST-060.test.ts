import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import request from 'supertest';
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
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import {
  ensureDependencyScheduledTask,
  ingestServiceDependencies,
} from '../../services/dependencies/dependency-service.js';

async function cleanupDependencyData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM service_dependencies WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM scheduled_tasks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

describeIfDb('HIST-060: mapa de dependencias entre servicios', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Dependencies Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Dependencies Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupDependencyData(pool, INTEG_TENANT_A);
    await cleanupDependencyData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('crea tarea programada semanal con prompt de descubrimiento de dependencias', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ensureDependencyScheduledTask(
      { pool, publishToServiceBus, logger: silentLogger },
      { tenantId: INTEG_TENANT_A, agentId: agent.id },
    );

    const { rows } = await pool.query<{ schedule_type: string; schedule_value: string; prompt: string }>(
      `SELECT schedule_type, schedule_value, prompt
       FROM scheduled_tasks
       WHERE tenant_id = $1 AND agent_id = $2 AND name = 'Service dependency discovery'`,
      [INTEG_TENANT_A, agent.id],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].schedule_type).toBe('every');
    expect(rows[0].schedule_value).toBe('7 days');
    expect(rows[0].prompt).toContain('conexiones TCP');
    expect(rows[0].prompt).toContain('nginx');
    expect(rows[0].prompt).toContain('connection strings');
  });

  it('almacena dependencias descubiertas como grafo dirigido con discovery_method', async () => {
    const source = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const target = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: source.id,
        collected_at: '2026-02-22T12:00:00Z',
        dependencies: [
          { target_agent_id: target.id, service_name: 'postgres', port: 5432, discovery_method: 'auto' },
        ],
      },
    );

    const { rows } = await pool.query<{ source_agent_id: string; target_agent_id: string; discovery_method: string; service_name: string; port: number }>(
      `SELECT source_agent_id, target_agent_id, discovery_method, service_name, port
       FROM service_dependencies WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      source_agent_id: source.id,
      target_agent_id: target.id,
      discovery_method: 'auto',
      service_name: 'postgres',
      port: 5432,
    });
  });

  it('API: GET /dependencies devuelve grafo completo con estado de agents', async () => {
    const source = await seedAgent(pool, INTEG_TENANT_A, { status: 'online', name: 'svc-a' });
    const target = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline', name: 'svc-b' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: source.id,
        collected_at: '2026-02-22T12:05:00Z',
        dependencies: [
          { target_agent_id: target.id, service_name: 'redis', port: 6379, discovery_method: 'auto' },
        ],
      },
    );

    const res = await request(app)
      .get('/dependencies')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.nodes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ agent_id: source.id, status: 'online' }),
        expect.objectContaining({ agent_id: target.id, status: 'offline' }),
      ]),
    );
    expect(res.body.data.edges).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ source_agent_id: source.id, target_agent_id: target.id, service_name: 'redis' }),
      ]),
    );
  });

  it('API: GET /agents/:id/dependencies devuelve dependencias entrantes y salientes', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentC = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: agentA.id,
        collected_at: '2026-02-22T12:10:00Z',
        dependencies: [
          { target_agent_id: agentB.id, service_name: 'http', port: 80, discovery_method: 'auto' },
        ],
      },
    );

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: agentC.id,
        collected_at: '2026-02-22T12:11:00Z',
        dependencies: [
          { target_agent_id: agentA.id, service_name: 'ssh', port: 22, discovery_method: 'auto' },
        ],
      },
    );

    const res = await request(app)
      .get(`/agents/${agentA.id}/dependencies`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.outgoing).toHaveLength(1);
    expect(res.body.data.incoming).toHaveLength(1);
    expect(res.body.data.outgoing[0].target_agent_id).toBe(agentB.id);
    expect(res.body.data.incoming[0].source_agent_id).toBe(agentC.id);
  });

  it('API: GET /agents/:id/impact devuelve recorrido del grafo (impact analysis)', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentC = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentD = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: agentA.id,
        collected_at: '2026-02-22T12:20:00Z',
        dependencies: [
          { target_agent_id: agentB.id, service_name: 'db', port: 5432, discovery_method: 'auto' },
        ],
      },
    );

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: agentB.id,
        collected_at: '2026-02-22T12:21:00Z',
        dependencies: [
          { target_agent_id: agentC.id, service_name: 'cache', port: 6379, discovery_method: 'auto' },
        ],
      },
    );

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: agentC.id,
        collected_at: '2026-02-22T12:22:00Z',
        dependencies: [
          { target_agent_id: agentD.id, service_name: 'queue', port: 5672, discovery_method: 'auto' },
        ],
      },
    );

    const res = await request(app)
      .get(`/agents/${agentA.id}/impact`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const impactedIds = res.body.data.impacted_agents.map((node: { agent_id: string }) => node.agent_id);
    expect(impactedIds).toEqual(expect.arrayContaining([agentB.id, agentC.id, agentD.id]));
    expect(res.body.data.edges.length).toBeGreaterThanOrEqual(3);
  });

  it('API: POST /dependencies permite crear dependencias manuales', async () => {
    const source = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const target = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const res = await request(app)
      .post('/dependencies')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        source_agent_id: source.id,
        target_agent_id: target.id,
        service_name: 'custom-service',
        port: 1234,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.discovery_method).toBe('manual');
    expect(res.body.data.service_name).toBe('custom-service');
  });

  it('actualizacion periodica detecta diff de dependencias (added/removed)', async () => {
    const source = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const targetA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const targetB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: source.id,
        collected_at: '2026-02-22T12:30:00Z',
        dependencies: [
          { target_agent_id: targetA.id, service_name: 'http', port: 80, discovery_method: 'auto' },
        ],
      },
    );

    const result = await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: source.id,
        collected_at: '2026-02-22T12:31:00Z',
        dependencies: [
          { target_agent_id: targetB.id, service_name: 'https', port: 443, discovery_method: 'auto' },
        ],
      },
    );

    const changeTypes = result.changes.map((change) => change.change_type);
    expect(changeTypes).toEqual(expect.arrayContaining(['added', 'removed']));

    const { rows } = await pool.query<{ active: boolean; target_agent_id: string }>(
      `SELECT active, target_agent_id FROM service_dependencies WHERE tenant_id = $1 AND source_agent_id = $2`,
      [INTEG_TENANT_A, source.id],
    );

    const removedRow = rows.find((row) => row.target_agent_id === targetA.id);
    expect(removedRow?.active).toBe(false);
  });

  it('RLS: cada tenant solo ve su propio grafo en GET /dependencies', async () => {
    const sourceA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const targetA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const sourceB = await seedAgent(pool, INTEG_TENANT_B, { status: 'online' });
    const targetB = await seedAgent(pool, INTEG_TENANT_B, { status: 'online' });

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        source_agent_id: sourceA.id,
        collected_at: '2026-02-22T12:40:00Z',
        dependencies: [
          { target_agent_id: targetA.id, service_name: 'db', port: 5432, discovery_method: 'auto' },
        ],
      },
    );

    await ingestServiceDependencies(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_B,
        source_agent_id: sourceB.id,
        collected_at: '2026-02-22T12:41:00Z',
        dependencies: [
          { target_agent_id: targetB.id, service_name: 'db', port: 5432, discovery_method: 'auto' },
        ],
      },
    );

    const res = await request(app)
      .get('/dependencies')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const edgeIds = res.body.data.edges.map((edge: { tenant_id: string }) => edge.tenant_id);
    expect(edgeIds.every((id: string) => id === INTEG_TENANT_A)).toBe(true);
  });
});
