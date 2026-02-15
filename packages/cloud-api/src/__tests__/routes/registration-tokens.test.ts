import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import pg from 'pg';
import path from 'node:path';
import { createRegistrationTokensRouter } from '../../routes/registration-tokens.js';
import { runMigrations } from '../../db/migrate.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../db/migrations',
);

const TENANT_A = '00000000-0000-0000-0000-aaaaaaaaaaaa';
const TENANT_B = '00000000-0000-0000-0000-bbbbbbbbbbbb';

describe('registration-tokens routes', () => {
  let pool: pg.Pool;

  function createTestApp(tenantId: string, userId?: string) {
    const app = express();
    app.use(express.json());
    app.use((req, _res, next) => {
      req.tenantId = tenantId;
      if (userId) req.userId = userId;
      next();
    });
    app.use(createRegistrationTokensRouter(pool));
    return app;
  }

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
    await runMigrations(pool, { migrationsDir: MIGRATIONS_DIR });

    const client = await pool.connect();
    try {
      await client.query(
        `INSERT INTO tenants (id, name) VALUES ($1, 'Reg Token Tenant A'), ($2, 'Reg Token Tenant B')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );
    } finally {
      client.release();
    }
  });

  beforeEach(async () => {
    // Clean up tokens between tests for isolation
    const client = await pool.connect();
    try {
      await client.query(
        'DELETE FROM registration_tokens WHERE tenant_id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    const client = await pool.connect();
    try {
      await client.query(
        'DELETE FROM registration_tokens WHERE tenant_id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
      await client.query('DELETE FROM tenants WHERE id IN ($1, $2)', [
        TENANT_A,
        TENANT_B,
      ]);
    } finally {
      client.release();
    }
    await pool.end();
  });

  describe('POST /registration-tokens', () => {
    it('should create a one-use token with defaults', async () => {
      const app = createTestApp(TENANT_A);
      const res = await request(app)
        .post('/registration-tokens')
        .send({});

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        type: 'one-use',
        max_uses: 1,
        use_count: 0,
      });
      // plain token is returned on creation
      expect(res.body.data.token).toBeDefined();
      expect(res.body.data.token).toHaveLength(43); // base64url of 32 bytes
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.expires_at).toBeDefined();
    });

    it('should create a multi-use token with custom max_uses', async () => {
      const app = createTestApp(TENANT_A);
      const res = await request(app)
        .post('/registration-tokens')
        .send({ type: 'multi-use', max_uses: 5, label: 'batch-deploy' });

      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        type: 'multi-use',
        max_uses: 5,
        label: 'batch-deploy',
      });
    });

    it('should reject invalid type', async () => {
      const app = createTestApp(TENANT_A);
      const res = await request(app)
        .post('/registration-tokens')
        .send({ type: 'permanent' });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 403 when no tenant context', async () => {
      const app = express();
      app.use(express.json());
      // No tenantId middleware
      app.use(createRegistrationTokensRouter(pool));

      const res = await request(app)
        .post('/registration-tokens')
        .send({});

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    });
  });

  describe('GET /registration-tokens', () => {
    it('should list tokens for the tenant', async () => {
      const app = createTestApp(TENANT_A);

      // Create two tokens first
      await request(app).post('/registration-tokens').send({ label: 'tok-1' });
      await request(app).post('/registration-tokens').send({ label: 'tok-2' });

      const res = await request(app).get('/registration-tokens');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      // Should NOT expose plain token in listing
      for (const token of res.body.data) {
        expect(token.token).toBeUndefined();
        expect(token.token_hash).toBeUndefined();
      }
    });

    it('should compute is_active correctly', async () => {
      const app = createTestApp(TENANT_A);

      // Create a token
      await request(app).post('/registration-tokens').send({});

      const res = await request(app).get('/registration-tokens');

      expect(res.status).toBe(200);
      expect(res.body.data[0].is_active).toBe(true);
    });

    it('should isolate tokens by tenant (RLS)', async () => {
      const appA = createTestApp(TENANT_A);
      const appB = createTestApp(TENANT_B);

      // Create token for tenant A
      await request(appA).post('/registration-tokens').send({ label: 'a-token' });
      // Create token for tenant B
      await request(appB).post('/registration-tokens').send({ label: 'b-token' });

      const resA = await request(appA).get('/registration-tokens');
      const resB = await request(appB).get('/registration-tokens');

      expect(resA.body.data).toHaveLength(1);
      expect(resA.body.data[0].label).toBe('a-token');

      expect(resB.body.data).toHaveLength(1);
      expect(resB.body.data[0].label).toBe('b-token');
    });
  });

  describe('DELETE /registration-tokens/:id', () => {
    it('should revoke a token and return 204', async () => {
      const app = createTestApp(TENANT_A);

      const createRes = await request(app)
        .post('/registration-tokens')
        .send({});
      const tokenId = createRes.body.data.id;

      const deleteRes = await request(app).delete(
        `/registration-tokens/${tokenId}`,
      );
      expect(deleteRes.status).toBe(204);

      // Verify it's revoked in listing
      const listRes = await request(app).get('/registration-tokens');
      const revoked = listRes.body.data.find(
        (t: { id: string }) => t.id === tokenId,
      );
      expect(revoked.revoked).toBe(true);
      expect(revoked.is_active).toBe(false);
    });

    it('should return 404 when revoking a token from another tenant', async () => {
      const appA = createTestApp(TENANT_A);
      const appB = createTestApp(TENANT_B);

      const createRes = await request(appA)
        .post('/registration-tokens')
        .send({});
      const tokenId = createRes.body.data.id;

      // Tenant B tries to revoke tenant A's token
      const deleteRes = await request(appB).delete(
        `/registration-tokens/${tokenId}`,
      );
      expect(deleteRes.status).toBe(404);
    });

    it('should return 404 when revoking already-revoked token', async () => {
      const app = createTestApp(TENANT_A);

      const createRes = await request(app)
        .post('/registration-tokens')
        .send({});
      const tokenId = createRes.body.data.id;

      // Revoke once
      await request(app).delete(`/registration-tokens/${tokenId}`);
      // Revoke again
      const res = await request(app).delete(
        `/registration-tokens/${tokenId}`,
      );
      expect(res.status).toBe(404);
    });

    it('should return 404 for non-existent token', async () => {
      const app = createTestApp(TENANT_A);
      const res = await request(app).delete(
        '/registration-tokens/00000000-0000-0000-0000-000000000099',
      );
      expect(res.status).toBe(404);
    });
  });
});
