import { it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import pg from 'pg';
import path from 'node:path';
import { createAgentsRouter } from '../../routes/agents.js';
import { runMigrations } from '../../db/migrate.js';
import { describeIfDb, TEST_DATABASE_URL } from '../helpers/db-availability.js';

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../db/migrations',
);

const TENANT_A = '00000000-0000-0000-0000-0000000000aa';
const TENANT_B = '00000000-0000-0000-0000-0000000000bb';
const AGENT_A1 = '11000000-0000-0000-0000-000000000001';
const AGENT_A2 = '11000000-0000-0000-0000-000000000002';
const AGENT_B1 = '11000000-0000-0000-0000-000000000003';

describeIfDb('GET /agents routes', () => {
  let pool: pg.Pool;

  function createTestApp(tenantId: string) {
    const app = express();
    app.use(express.json());
    // Inject tenantId to simulate auth + tenant isolation middleware
    app.use((req, _res, next) => {
      req.tenantId = tenantId;
      next();
    });
    app.use(createAgentsRouter(pool));
    return app;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    await runMigrations(pool, { migrationsDir: MIGRATIONS_DIR });

    const client = await pool.connect();
    try {
      await client.query(
        `INSERT INTO tenants (id, name) VALUES ($1, 'Test Tenant A'), ($2, 'Test Tenant B')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );
      await client.query(
        `INSERT INTO agents (id, tenant_id, name, fingerprint, status) VALUES
           ($1, $4, 'Agent A1', 'fp-agents-test-a1', 'online'),
           ($2, $4, 'Agent A2', 'fp-agents-test-a2', 'offline'),
           ($3, $5, 'Agent B1', 'fp-agents-test-b1', 'online')
         ON CONFLICT (id) DO NOTHING`,
        [AGENT_A1, AGENT_A2, AGENT_B1, TENANT_A, TENANT_B],
      );
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM agents WHERE id IN ($1, $2, $3)', [
        AGENT_A1,
        AGENT_A2,
        AGENT_B1,
      ]);
      await client.query('DELETE FROM tenants WHERE id IN ($1, $2)', [
        TENANT_A,
        TENANT_B,
      ]);
    } finally {
      client.release();
    }
    await pool.end();
  });

  it('GET /agents should return only agents of the current tenant', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get('/agents');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data.map((a: { name: string }) => a.name).sort()).toEqual([
      'Agent A1',
      'Agent A2',
    ]);
    expect(res.body.meta.total).toBe(2);
  });

  it('GET /agents should support pagination', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get('/agents?page=1&pageSize=1');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.meta).toEqual({ total: 2, page: 1, pageSize: 1 });
  });

  it('GET /agents/:id should return agent belonging to current tenant', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get(`/agents/${AGENT_A1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Agent A1');
  });

  it('GET /agents/:id should return 404 for agent of another tenant', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get(`/agents/${AGENT_B1}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('GET /agents/:id should return 404 for non-existent agent', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get(
      '/agents/00000000-0000-0000-0000-999999999999',
    );

    expect(res.status).toBe(404);
  });

  it('GET /agents/:id should return registered_at as ISO timestamp', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get(`/agents/${AGENT_A1}`);

    expect(res.status).toBe(200);
    expect(res.body.data.registered_at).toBeDefined();
    expect(new Date(res.body.data.registered_at).toString()).not.toBe('Invalid Date');
  });

  it('GET /agents/:id should return os as string (not object)', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get(`/agents/${AGENT_A1}`);

    expect(res.status).toBe(200);
    expect(typeof res.body.data.os).toBe('string');
  });

  it('GET /agents should return registered_at for each agent', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app).get('/agents');

    expect(res.status).toBe(200);
    for (const agent of res.body.data) {
      expect(agent.registered_at).toBeDefined();
      expect(new Date(agent.registered_at).toString()).not.toBe('Invalid Date');
    }
  });

  it('PATCH /agents/:id should update the agent name', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch(`/agents/${AGENT_A1}`)
      .send({ name: 'Servidor Producción 1' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Servidor Producción 1');

    // Verify the name persisted
    const getRes = await request(app).get(`/agents/${AGENT_A1}`);
    expect(getRes.body.data.name).toBe('Servidor Producción 1');
  });

  it('PATCH /agents/:id should reject empty name', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch(`/agents/${AGENT_A1}`)
      .send({ name: '   ' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH /agents/:id should reject name longer than 255 chars', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch(`/agents/${AGENT_A1}`)
      .send({ name: 'x'.repeat(256) });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('PATCH /agents/:id should return 404 for agent of another tenant', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch(`/agents/${AGENT_B1}`)
      .send({ name: 'Hacked' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('PATCH /agents/:id should return 404 for invalid UUID', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch('/agents/not-a-uuid')
      .send({ name: 'Test' });

    expect(res.status).toBe(404);
  });

  it('PATCH /agents/:id should trim whitespace from name', async () => {
    const app = createTestApp(TENANT_A);
    const res = await request(app)
      .patch(`/agents/${AGENT_A2}`)
      .send({ name: '  Servidor DB  ' });

    expect(res.status).toBe(200);
    expect(res.body.data.name).toBe('Servidor DB');
  });
});
