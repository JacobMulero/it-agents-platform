import { it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import pg from 'pg';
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
import { processCommandResult } from '../../services/command-result-service.js';
import { describeIfDb } from '../helpers/db-availability.js';

describeIfDb('integration: http-api-e2e', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'HTTP Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'HTTP Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });

    // Clean test data
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM commands WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agent_configurations WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM agents WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
      await client.query('DELETE FROM registration_tokens WHERE tenant_id IN ($1, $2)', [INTEG_TENANT_A, INTEG_TENANT_B]);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('1. Health check', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('2. CRUD completo de tokens', async () => {
    // Create token
    const createRes = await request(app)
      .post('/registration-tokens')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({});
    expect(createRes.status).toBe(201);
    expect(createRes.body.data.token).toBeDefined();
    const tokenId = createRes.body.data.id;

    // List tokens - plain token should not be visible
    const listRes = await request(app)
      .get('/registration-tokens')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].token).toBeUndefined();

    // Revoke token
    const deleteRes = await request(app)
      .delete(`/registration-tokens/${tokenId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(deleteRes.status).toBe(204);

    // Verify revoked
    const listRes2 = await request(app)
      .get('/registration-tokens')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(listRes2.body.data[0].revoked).toBe(true);
  });

  it('3. Listar agents (vacío y con datos)', async () => {
    // Empty list
    const emptyRes = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data).toHaveLength(0);

    // Seed an agent
    await seedAgent(pool, INTEG_TENANT_A, {
      name: 'srv-web-01',
      hostname: 'srv-web-01.empresa.local',
      status: 'online',
    });

    // Non-empty list
    const listRes = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].name).toBe('srv-web-01');
    expect(listRes.body.data[0].hostname).toBe('srv-web-01.empresa.local');
  });

  it('4. Flujo comando HTTP completo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    // POST command
    const postRes = await request(app)
      .post(`/agents/${agent.id}/commands`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ command: 'hostname' });
    expect(postRes.status).toBe(201);
    const commandId = postRes.body.data.command_id;

    // GET command - pending
    const getRes1 = await request(app)
      .get(`/commands/${commandId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(getRes1.status).toBe(200);
    expect(getRes1.body.data.status).toBe('pending');

    // Simulate result via service
    await processCommandResult(
      {
        command_id: commandId,
        agent_id: agent.id,
        status: 'success',
        output: 'srv-web-01\n',
        exit_code: 0,
        started_at: '2026-02-15T10:00:00Z',
        completed_at: '2026-02-15T10:00:00.100Z',
        duration_ms: 100,
      },
      { pool, logger: silentLogger },
    );

    // GET command - success
    const getRes2 = await request(app)
      .get(`/commands/${commandId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(getRes2.status).toBe(200);
    expect(getRes2.body.data.status).toBe('success');
  });

  it('5. Comando a agent inexistente', async () => {
    const res = await request(app)
      .post('/agents/00000000-0000-0000-0000-ffffffffffff/commands')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ command: 'hostname' });
    expect(res.status).toBe(404);
  });

  it('6. Validación de entrada', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    // Empty command
    const emptyCmd = await request(app)
      .post(`/agents/${agent.id}/commands`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ command: '' });
    expect(emptyCmd.status).toBe(400);

    // Invalid timeout
    const badTimeout = await request(app)
      .post(`/agents/${agent.id}/commands`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ command: 'hostname', timeout_seconds: 9999 });
    expect(badTimeout.status).toBe(400);
  });

  it('7. Paginación', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    // Create 5 commands
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post(`/agents/${agent.id}/commands`)
        .set('X-Tenant-Id', INTEG_TENANT_A)
        .send({ command: `cmd-${i}` });
    }

    const res = await request(app)
      .get(`/agents/${agent.id}/commands?limit=2`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta.total).toBe(5);
  });

  it('8. Aislamiento tenant vía X-Tenant-Id', async () => {
    // Seed agent for tenant A
    await seedAgent(pool, INTEG_TENANT_A, {
      name: 'private-agent',
      status: 'online',
    });

    // Tenant B should see 0 agents
    const res = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_B);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);

    // Tenant A should see 1 agent
    const resA = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    expect(resA.status).toBe(200);
    expect(resA.body.data).toHaveLength(1);
  });
});
