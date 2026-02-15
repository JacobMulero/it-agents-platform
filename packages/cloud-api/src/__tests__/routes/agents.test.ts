import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import pg from 'pg';
import path from 'node:path';
import { createAgentsRouter } from '../../routes/agents.js';
import { runMigrations } from '../../db/migrate.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../db/migrations',
);

const TENANT_A = '00000000-0000-0000-0000-0000000000aa';
const TENANT_B = '00000000-0000-0000-0000-0000000000bb';
const AGENT_A1 = '11000000-0000-0000-0000-000000000001';
const AGENT_A2 = '11000000-0000-0000-0000-000000000002';
const AGENT_B1 = '11000000-0000-0000-0000-000000000003';

describe('GET /agents routes', () => {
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
});
