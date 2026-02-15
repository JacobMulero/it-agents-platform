import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { withTenantContext } from '../../db/tenant-context.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

describe('tenant-context', () => {
  let pool: pg.Pool;

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
  });

  afterAll(async () => {
    await pool.end();
  });

  it('should execute callback within transaction with SET LOCAL rls.tenant_id', async () => {
    const tenantId = '550e8400-e29b-41d4-a716-446655440000';
    const queries: string[] = [];

    // Use a real connection to verify SET LOCAL works
    const result = await withTenantContext(pool, tenantId, async (client) => {
      const res = await client.query(
        "SELECT current_setting('rls.tenant_id', true) AS tid",
      );
      return res.rows[0].tid;
    });

    expect(result).toBe(tenantId);
  });

  it('should ROLLBACK and propagate error if callback throws', async () => {
    const tenantId = '550e8400-e29b-41d4-a716-446655440001';
    const testError = new Error('callback failed');

    await expect(
      withTenantContext(pool, tenantId, async () => {
        throw testError;
      }),
    ).rejects.toThrow('callback failed');
  });

  it('should isolate tenant context per transaction', async () => {
    const tenantA = '550e8400-e29b-41d4-a716-446655440010';
    const tenantB = '550e8400-e29b-41d4-a716-446655440020';

    const [resultA, resultB] = await Promise.all([
      withTenantContext(pool, tenantA, async (client) => {
        const res = await client.query(
          "SELECT current_setting('rls.tenant_id', true) AS tid",
        );
        return res.rows[0].tid;
      }),
      withTenantContext(pool, tenantB, async (client) => {
        const res = await client.query(
          "SELECT current_setting('rls.tenant_id', true) AS tid",
        );
        return res.rows[0].tid;
      }),
    ]);

    expect(resultA).toBe(tenantA);
    expect(resultB).toBe(tenantB);
  });
});
