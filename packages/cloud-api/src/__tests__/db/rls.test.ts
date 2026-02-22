import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import path from 'node:path';
import { runMigrations } from '../../db/migrate.js';
import { describeIfDb, TEST_DATABASE_URL } from '../helpers/db-availability.js';

const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../db/migrations',
);

const TENANT_A = '00000000-0000-0000-0000-00000000000a';
const TENANT_B = '00000000-0000-0000-0000-00000000000b';

/**
 * Execute a callback as app_user with a specific tenant context.
 * This simulates the production pattern: SET ROLE app_user + SET LOCAL rls.tenant_id.
 */
async function asAppUserWithTenant<T>(
  pool: pg.Pool,
  tenantId: string,
  callback: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_user');
    await client.query(`SET LOCAL app.tenant_id = '${tenantId}'`);
    await client.query(`SET LOCAL rls.tenant_id = '${tenantId}'`);
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

describeIfDb('RLS integration', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });

    // Run migrations to create tables
    await runMigrations(pool, { migrationsDir: MIGRATIONS_DIR });

    // Seed test data as superuser (bypasses RLS)
    const client = await pool.connect();
    try {
      await client.query(
        `INSERT INTO tenants (id, name) VALUES ($1, 'Tenant A'), ($2, 'Tenant B')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );

      await client.query(
        `INSERT INTO agents (id, tenant_id, name, fingerprint, status)
         VALUES
           ('10000000-0000-0000-0000-000000000001', $1, 'Agent A1', 'fp-a1', 'online'),
           ('10000000-0000-0000-0000-000000000002', $2, 'Agent B1', 'fp-b1', 'online')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );

      await client.query(
        `INSERT INTO users (id, tenant_id, entra_id, email, role)
         VALUES
           ('20000000-0000-0000-0000-000000000001', $1, 'entra-a1', 'a1@test.com', 'admin'),
           ('20000000-0000-0000-0000-000000000002', $2, 'entra-b1', 'b1@test.com', 'admin')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );

      await client.query(
        `INSERT INTO agent_configurations (id, tenant_id, agent_id)
         VALUES
           ('30000000-0000-0000-0000-000000000001', $1, '10000000-0000-0000-0000-000000000001'),
           ('30000000-0000-0000-0000-000000000002', $2, '10000000-0000-0000-0000-000000000002')
         ON CONFLICT (id) DO NOTHING`,
        [TENANT_A, TENANT_B],
      );
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    // Clean up test data as superuser
    const client = await pool.connect();
    try {
      await client.query(
        'DELETE FROM agent_configurations WHERE tenant_id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
      await client.query(
        'DELETE FROM agents WHERE tenant_id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
      await client.query(
        'DELETE FROM users WHERE tenant_id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
      await client.query(
        'DELETE FROM tenants WHERE id IN ($1, $2)',
        [TENANT_A, TENANT_B],
      );
    } finally {
      client.release();
    }
    await pool.end();
  });

  describe('agents table', () => {
    it('as app_user, should only see agents for current tenant', async () => {
      const agents = await asAppUserWithTenant(pool, TENANT_A, async (client) => {
        const res = await client.query('SELECT name FROM agents ORDER BY name');
        return res.rows;
      });

      expect(agents).toHaveLength(1);
      expect(agents[0].name).toBe('Agent A1');
    });

    it('as app_user, should not see agents from another tenant', async () => {
      const agents = await asAppUserWithTenant(pool, TENANT_B, async (client) => {
        const res = await client.query('SELECT name FROM agents ORDER BY name');
        return res.rows;
      });

      expect(agents).toHaveLength(1);
      expect(agents[0].name).toBe('Agent B1');
    });

    it('as app_user, should block INSERT with mismatched tenant_id', async () => {
      await expect(
        asAppUserWithTenant(pool, TENANT_A, async (client) => {
          await client.query(
            `INSERT INTO agents (tenant_id, name, fingerprint, status)
             VALUES ($1, 'Hacked Agent', 'fp-hack', 'online')`,
            [TENANT_B],
          );
        }),
      ).rejects.toThrow();
    });
  });

  describe('users table', () => {
    it('as app_user, should only see users for current tenant', async () => {
      const users = await asAppUserWithTenant(pool, TENANT_A, async (client) => {
        const res = await client.query('SELECT email FROM users ORDER BY email');
        return res.rows;
      });

      expect(users).toHaveLength(1);
      expect(users[0].email).toBe('a1@test.com');
    });
  });

  describe('agent_configurations table', () => {
    it('as app_user, should only see configs for current tenant', async () => {
      const configs = await asAppUserWithTenant(pool, TENANT_A, async (client) => {
        const res = await client.query('SELECT * FROM agent_configurations');
        return res.rows;
      });

      expect(configs).toHaveLength(1);
      expect(configs[0].tenant_id).toBe(TENANT_A);
    });
  });

  describe('without tenant context', () => {
    it('as app_user without SET LOCAL tenant_id, should return 0 rows', async () => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SET LOCAL ROLE app_user');
        // No SET LOCAL rls.tenant_id -> current_setting returns NULL -> 0 rows
        const res = await client.query('SELECT * FROM agents');
        await client.query('COMMIT');
        expect(res.rows).toHaveLength(0);
      } finally {
        client.release();
      }
    });
  });

  describe('FORCE ROW LEVEL SECURITY', () => {
    it('should have relforcerowsecurity=true for all multi-tenant tables', async () => {
      const client = await pool.connect();
      try {
        const res = await client.query(
          `SELECT relname, relforcerowsecurity
           FROM pg_class
           WHERE relname IN ('agents', 'users', 'agent_configurations')
           ORDER BY relname`,
        );

        for (const row of res.rows) {
          expect(row.relforcerowsecurity).toBe(true);
        }
        expect(res.rows).toHaveLength(3);
      } finally {
        client.release();
      }
    });
  });
});
