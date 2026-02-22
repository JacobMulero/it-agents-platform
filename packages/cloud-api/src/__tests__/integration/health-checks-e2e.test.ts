import { it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { setupIntegrationDb } from '../helpers/integration-setup.js';
import { DatabaseCheck } from '../../health/checks/database-check.js';
import { HealthCheckService } from '../../health/health-check-service.js';
import { describeIfDb } from '../helpers/db-availability.js';

describeIfDb('integration: health-checks-e2e', () => {
  let pool: pg.Pool;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('DatabaseCheck returns healthy against real PostgreSQL', async () => {
    const check = new DatabaseCheck({ pool });
    const result = await check.execute();

    expect(result.name).toBe('database');
    expect(result.status).toBe('healthy');
    expect(result.latency_ms).toBeGreaterThanOrEqual(0);
    expect(result.latency_ms).toBeLessThan(5000);
    expect(result.details).toBeDefined();
    expect(result.details!.total_connections).toBeGreaterThanOrEqual(0);
  });

  it('HealthCheckService aggregates real DB check as healthy', async () => {
    const dbCheck = new DatabaseCheck({ pool });
    const svc = new HealthCheckService([dbCheck], ['database']);

    const allResult = await svc.checkAll();
    expect(allResult.status).toBe('healthy');
    expect(allResult.checks).toHaveLength(1);

    const readyResult = await svc.checkReadiness();
    expect(readyResult.status).toBe('healthy');
  });

  it('DatabaseCheck returns unhealthy against closed pool', async () => {
    const closedPool = new pg.Pool({
      connectionString: 'postgresql://invalid:invalid@localhost:59999/nonexistent',
      connectionTimeoutMillis: 500,
    });

    const check = new DatabaseCheck({ pool: closedPool, timeoutMs: 1000 });
    const result = await check.execute();

    expect(result.name).toBe('database');
    expect(result.status).toBe('unhealthy');
    expect(result.error).toBeDefined();

    await closedPool.end();
  });
});
