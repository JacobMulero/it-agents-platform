import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import pg from 'pg';
import { setupIntegrationDb, seedTenant, seedAgent, cleanupTenant } from '../helpers/integration-setup.js';
import {
  bulkInsertMetrics,
  queryMetrics,
  type MetricRow,
} from '../../repositories/metrics-repository.js';

const DB_URL = process.env.DATABASE_URL ?? 'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';
const itReal = DB_URL ? it : it.skip;

const TEST_TENANT_A = 'cccccccc-0000-0000-0000-111111111111';
const TEST_TENANT_B = 'cccccccc-0000-0000-0000-222222222222';

describe('metrics-repository integration', () => {
  let pool: pg.Pool;
  let agentIdA: string;
  let agentIdB: string;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, TEST_TENANT_A, { name: 'Metrics Test Tenant A' });
    await seedTenant(pool, TEST_TENANT_B, { name: 'Metrics Test Tenant B' });
    const agentA = await seedAgent(pool, TEST_TENANT_A, { name: 'metrics-agent-a', status: 'online' });
    const agentB = await seedAgent(pool, TEST_TENANT_B, { name: 'metrics-agent-b', status: 'online' });
    agentIdA = agentA.id;
    agentIdB = agentB.id;
  });

  afterAll(async () => {
    // Clean up metrics for the test tenants
    const client = await pool.connect();
    try {
      await client.query(`DELETE FROM agent_metrics WHERE tenant_id IN ($1, $2)`, [TEST_TENANT_A, TEST_TENANT_B]);
    } finally {
      client.release();
    }
    await cleanupTenant(pool, TEST_TENANT_A);
    await cleanupTenant(pool, TEST_TENANT_B);
    await pool.end();
  });

  itReal('should insert metrics with correct tenant and retrieve them with RLS', async () => {
    const now = new Date().toISOString();
    const samples: MetricRow[] = [
      {
        tenant_id: TEST_TENANT_A,
        agent_id: agentIdA,
        metric_name: 'cpu.usage_percent',
        metric_value: 45.5,
        metric_unit: 'percent',
        source: 'native',
        tags: {},
        anomalies: [],
        collected_at: now,
      },
    ];

    await bulkInsertMetrics(pool, TEST_TENANT_A, samples);

    const rows = await queryMetrics(pool, TEST_TENANT_A, {
      agent_id: agentIdA,
      from: new Date(Date.now() - 60000).toISOString(),
    });

    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].metric_name).toBe('cpu.usage_percent');
    expect(rows[0].metric_value).toBe(45.5);
  });

  itReal('should not return metrics of tenant B when querying as tenant A (RLS isolation)', async () => {
    const now = new Date().toISOString();
    const samplesB: MetricRow[] = [
      {
        tenant_id: TEST_TENANT_B,
        agent_id: agentIdB,
        metric_name: 'cpu.usage_percent',
        metric_value: 99.9,
        metric_unit: 'percent',
        source: 'native',
        tags: {},
        anomalies: [],
        collected_at: now,
      },
    ];

    await bulkInsertMetrics(pool, TEST_TENANT_B, samplesB);

    // Query as tenant A - should NOT see tenant B's metrics
    const rowsA = await queryMetrics(pool, TEST_TENANT_A, {
      agent_id: agentIdB, // trying to query agent from tenant B
      from: new Date(Date.now() - 60000).toISOString(),
    });

    expect(rowsA.every((r) => r.tenant_id === TEST_TENANT_A)).toBe(true);
    // Should not see tenant B's 99.9 value
    expect(rowsA.some((r) => r.metric_value === 99.9)).toBe(false);
  });

  itReal('should insert multiple samples in a single bulk operation', async () => {
    const base = new Date().toISOString();
    const samples: MetricRow[] = Array.from({ length: 10 }, (_, i) => ({
      tenant_id: TEST_TENANT_A,
      agent_id: agentIdA,
      metric_name: `test.metric.${i}`,
      metric_value: i * 1.5,
      metric_unit: 'count',
      source: 'native',
      tags: { index: String(i) },
      anomalies: [],
      collected_at: new Date(Date.now() + i * 100).toISOString(),
    }));

    await bulkInsertMetrics(pool, TEST_TENANT_A, samples);

    const rows = await queryMetrics(pool, TEST_TENANT_A, {
      agent_id: agentIdA,
      from: new Date(Date.now() - 5000).toISOString(),
      metric_name: 'test.metric.5',
    });

    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].metric_value).toBe(7.5);
  });
});
