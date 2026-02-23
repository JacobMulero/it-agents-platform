import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { performance } from 'node:perf_hooks';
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

async function cleanupSearchData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM diagnostic_actions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM commands WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbook_executions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbooks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agent_groups WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM groups WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

async function seedAlertRule(pool: pg.Pool, tenantId: string, agentId: string) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
     VALUES ($1, $2, 'CPU High', 'cpu.usage_percent', 'threshold', $3, 60, 'critical', true)
     RETURNING id`,
    [tenantId, agentId, JSON.stringify({ type: 'threshold', operator: '>', value: 90 })],
  );
  return rows[0].id;
}

describeIfDb('HIST-068: busqueda global y filtrado avanzado', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Search Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Search Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupSearchData(pool, INTEG_TENANT_A);
    await cleanupSearchData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('API: GET /search?q=texto&types=... devuelve resultados agrupados con highlight', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, {
      name: 'nginx-agent',
      hostname: 'nginx-host',
      status: 'online',
    });
    await pool.query('UPDATE agents SET ip_address = $1 WHERE id = $2', ['10.0.0.5', agent.id]);

    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id);
    await pool.query(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, status, severity, metric_name, message, fired_at)
       VALUES ($1, $2, $3, 'active', 'critical', 'nginx.status', 'nginx is down', NOW())`,
      [INTEG_TENANT_A, agent.id, ruleId],
    );

    await pool.query(
      `INSERT INTO commands (tenant_id, agent_id, command, status, output)
       VALUES ($1, $2, $3, 'success', $4)`,
      [INTEG_TENANT_A, agent.id, 'systemctl restart nginx', 'nginx restarted OK'],
    );

    await pool.query(
      `INSERT INTO runbooks (tenant_id, name, description, steps, enabled)
       VALUES ($1, $2, $3, '[]', true)`,
      [INTEG_TENANT_A, 'Restart nginx', 'Runbook para nginx'],
    );

    await pool.query(
      `INSERT INTO diagnostics (tenant_id, agent_id, trigger, status, ai_response, completed_at)
       VALUES ($1, $2, 'manual', 'completed', $3, NOW())`,
      [
        INTEG_TENANT_A,
        agent.id,
        JSON.stringify({ summary: 'nginx crashed due to config', model_used: 'test', duration_ms: 10 }),
      ],
    );

    const res = await request(app)
      .get('/search?q=nginx&types=agents,alerts,commands,runbooks,diagnostics')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.agents.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.alerts.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.commands.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.runbooks.total).toBeGreaterThanOrEqual(1);
    expect(res.body.data.diagnostics.total).toBeGreaterThanOrEqual(1);

    expect(res.body.data.agents.items[0].highlight).toContain('<mark>');
  });

  it('API: limita a 10 resultados por tipo con total completo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    for (let i = 0; i < 12; i++) {
      await pool.query(
        `INSERT INTO commands (tenant_id, agent_id, command, status, output)
         VALUES ($1, $2, $3, 'success', $4)`,
        [INTEG_TENANT_A, agent.id, `bulk-${i} nginx`, `output ${i}`],
      );
    }

    const res = await request(app)
      .get('/search?q=nginx&types=commands')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.commands.total).toBe(12);
    expect(res.body.data.commands.items).toHaveLength(10);
  });

  it('API: filtros avanzados (date_range, status, severity, agent_id, group_id) acotan resultados', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });

    const { rows: groupRows } = await pool.query<{ id: string }>(
      `INSERT INTO groups (tenant_id, name)
       VALUES ($1, 'Prod')
       RETURNING id`,
      [INTEG_TENANT_A],
    );
    const groupId = groupRows[0].id;
    await pool.query(
      `INSERT INTO agent_groups (tenant_id, agent_id, group_id)
       VALUES ($1, $2, $3)`,
      [INTEG_TENANT_A, agentA.id, groupId],
    );

    const ruleA = await seedAlertRule(pool, INTEG_TENANT_A, agentA.id);
    const ruleB = await seedAlertRule(pool, INTEG_TENANT_A, agentB.id);

    await pool.query(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, status, severity, metric_name, message, fired_at)
       VALUES ($1, $2, $3, 'active', 'critical', 'cpu.usage', 'cpu spike', '2026-02-22T10:00:00Z')`,
      [INTEG_TENANT_A, agentA.id, ruleA],
    );
    await pool.query(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, status, severity, metric_name, message, fired_at)
       VALUES ($1, $2, $3, 'resolved', 'warning', 'cpu.usage', 'cpu spike', '2026-02-10T10:00:00Z')`,
      [INTEG_TENANT_A, agentB.id, ruleB],
    );

    const res = await request(app)
      .get(`/search?q=cpu&types=alerts&status=active&severity=critical&agent_id=${agentA.id}&group_id=${groupId}&date_range=2026-02-20,2026-02-23`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.alerts.total).toBe(1);
    expect(res.body.data.alerts.items[0].agent_id).toBe(agentA.id);
  });

  it('API: respeta RLS y solo devuelve resultados del tenant', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { name: 'private-agent' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id);
    await pool.query(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, status, severity, metric_name, message)
       VALUES ($1, $2, $3, 'active', 'critical', 'cpu.usage', 'private alert')`,
      [INTEG_TENANT_A, agent.id, ruleId],
    );

    const res = await request(app)
      .get('/search?q=private&types=alerts,agents')
      .set('X-Tenant-Id', INTEG_TENANT_B);

    expect(res.status).toBe(200);
    expect(res.body.data.alerts.total).toBe(0);
    expect(res.body.data.agents.total).toBe(0);
  });

  it('API: busqueda vacia devuelve items recientes', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id);
    await pool.query(
      `INSERT INTO alerts
         (tenant_id, agent_id, rule_id, status, severity, metric_name, message, fired_at)
       VALUES ($1, $2, $3, 'active', 'critical', 'cpu.usage', 'recent alert', NOW())`,
      [INTEG_TENANT_A, agent.id, ruleId],
    );
    await pool.query(
      `INSERT INTO commands (tenant_id, agent_id, command, status, output)
       VALUES ($1, $2, 'recent command', 'success', 'ok')`,
      [INTEG_TENANT_A, agent.id],
    );

    const res = await request(app)
      .get('/search')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.alerts.items.length).toBeGreaterThan(0);
    expect(res.body.data.commands.items.length).toBeGreaterThan(0);
  });

  it('BD: existen indices GIN para full-text search', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes
       WHERE indexname IN (
         'idx_agents_search_vector',
         'idx_alerts_search_vector',
         'idx_commands_search_vector',
         'idx_runbooks_search_vector',
         'idx_diagnostics_search_vector'
       )`,
    );

    const names = rows.map((row) => row.indexname).sort();
    expect(names).toEqual([
      'idx_agents_search_vector',
      'idx_alerts_search_vector',
      'idx_commands_search_vector',
      'idx_diagnostics_search_vector',
      'idx_runbooks_search_vector',
    ].sort());
  });

  it('API: responde en menos de 500ms para datasets tipicos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    for (let i = 0; i < 50; i++) {
      await pool.query(
        `INSERT INTO commands (tenant_id, agent_id, command, status, output)
         VALUES ($1, $2, $3, 'success', $4)`,
        [INTEG_TENANT_A, agent.id, `perf-${i} nginx`, `output ${i}`],
      );
    }

    const start = performance.now();
    const res = await request(app)
      .get('/search?q=nginx&types=commands')
      .set('X-Tenant-Id', INTEG_TENANT_A);
    const elapsed = performance.now() - start;

    expect(res.status).toBe(200);
    expect(elapsed).toBeLessThan(500);
  });
});
