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

async function cleanupOperationalData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM runbook_executions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbooks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM incidents WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

async function seedRunbook(pool: pg.Pool, tenantId: string, name: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO runbooks (tenant_id, name, description, steps, enabled)
     VALUES ($1, $2, $3, $4, true)
     RETURNING id`,
    [tenantId, name, 'Ops runbook', JSON.stringify([{ order: 1, name: 'Step', prompt: 'echo ok', success_condition: 'exit_code == 0', on_failure: 'stop', max_retries: 0, timeout_seconds: 10, requires_approval: false, condition: { type: 'always' } }])],
  );
  return rows[0].id;
}

async function seedAlertRule(
  pool: pg.Pool,
  tenantId: string,
  agentId: string,
  type: 'threshold' | 'absence' | 'change',
  metricName: string,
): Promise<string> {
  const condition = type === 'threshold'
    ? { type: 'threshold', operator: '>', value: 90 }
    : type === 'absence'
      ? { type: 'absence' }
      : { type: 'change', change_percent: 20 };

  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
     VALUES ($1, $2, $3, $4, $5, $6, 60, 'critical', true)
     RETURNING id`,
    [tenantId, agentId, `Rule-${metricName}`, metricName, type, JSON.stringify(condition)],
  );
  return rows[0].id;
}

async function seedIncident(pool: pg.Pool, tenantId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO incidents (tenant_id, title, severity, status, alert_ids, agent_ids, correlation_reason)
     VALUES ($1, $2, 'critical', 'active', '{}', '{}', 'correlation')
     RETURNING id`,
    [tenantId, 'Incident'],
  );
  return rows[0].id;
}

async function seedResolvedAlert(
  pool: pg.Pool,
  input: {
    tenantId: string;
    agentId: string;
    ruleId: string;
    firedAt: Date;
    resolvedAt: Date;
    resolvedBy: 'self-healing' | 'manual' | 'system';
    incidentId?: string | null;
  },
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alerts
       (tenant_id, agent_id, rule_id, status, severity, metric_name, metric_value, threshold_value,
        message, fired_at, resolved_at, resolved_by, incident_id)
     VALUES ($1, $2, $3, 'resolved', 'critical', 'cpu.usage_percent', 95, 90,
        'CPU high', $4, $5, $6, $7)
     RETURNING id`,
    [
      input.tenantId,
      input.agentId,
      input.ruleId,
      input.firedAt.toISOString(),
      input.resolvedAt.toISOString(),
      input.resolvedBy,
      input.incidentId ?? null,
    ],
  );
  return rows[0].id;
}

async function seedRunbookExecution(
  pool: pg.Pool,
  input: {
    tenantId: string;
    runbookId: string;
    agentId: string;
    status: 'completed' | 'failed';
    startedAt: Date;
    completedAt: Date;
  },
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO runbook_executions
       (runbook_id, agent_id, tenant_id, trigger, status, current_step, step_results, started_at, completed_at)
     VALUES ($1, $2, $3, 'alert', $4, 1, '[]', $5, $6)
     RETURNING id`,
    [
      input.runbookId,
      input.agentId,
      input.tenantId,
      input.status,
      input.startedAt.toISOString(),
      input.completedAt.toISOString(),
    ],
  );
  return rows[0].id;
}

describeIfDb('HIST-057: metricas de efectividad operativa', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Ops Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Ops Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupOperationalData(pool, INTEG_TENANT_A);
    await cleanupOperationalData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('API: GET /metrics/operational acepta period y group_by', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id, 'threshold', 'cpu.usage_percent');

    const now = new Date();
    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agent.id,
      ruleId,
      firedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 10 * 60 * 1000),
      resolvedBy: 'self-healing',
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=agent')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.period).toBe('7d');
    expect(res.body.data.breakdown.group_by).toBe('agent');
  });

  it('Metricas calculadas: MTTR promedio/p50/p90/p95 y porcentajes', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleA = await seedAlertRule(pool, INTEG_TENANT_A, agentA.id, 'threshold', 'cpu.usage_percent');
    const ruleB = await seedAlertRule(pool, INTEG_TENANT_A, agentB.id, 'absence', 'heartbeat.missing');

    const incidentId = await seedIncident(pool, INTEG_TENANT_A);
    const now = new Date();

    const durations = [10, 20, 40, 100];

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentA.id,
      ruleId: ruleA,
      firedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000 + durations[0] * 60 * 1000),
      resolvedBy: 'self-healing',
    });

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentA.id,
      ruleId: ruleA,
      firedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000 + durations[1] * 60 * 1000),
      resolvedBy: 'manual',
      incidentId,
    });

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentB.id,
      ruleId: ruleB,
      firedAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 24 * 60 * 60 * 1000 + durations[2] * 60 * 1000),
      resolvedBy: 'self-healing',
    });

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentB.id,
      ruleId: ruleB,
      firedAt: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 4 * 24 * 60 * 60 * 1000 + durations[3] * 60 * 1000),
      resolvedBy: 'manual',
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=alert_type')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const { mttr, resolution, totals } = res.body.data;

    const avgMs = (durations.reduce((a, b) => a + b, 0) / durations.length) * 60 * 1000;

    expect(mttr.avg_ms).toBeCloseTo(avgMs, -2);
    expect(mttr.p50_ms).toBeCloseTo(1_800_000, -2);
    expect(mttr.p90_ms).toBeCloseTo(4_920_000, -2);
    expect(mttr.p95_ms).toBeCloseTo(5_460_000, -2);

    expect(resolution.self_healing_pct).toBeCloseTo(50, 1);
    expect(resolution.manual_pct).toBeCloseTo(50, 1);
    expect(resolution.escalated_pct).toBeCloseTo(25, 1);

    expect(totals.alerts).toBe(4);
    expect(totals.incidents).toBe(1);
  });

  it('Comparativa periodos: delta de MTTR vs periodo anterior', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id, 'threshold', 'cpu.usage_percent');

    const now = new Date();

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agent.id,
      ruleId,
      firedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000 + 10 * 60 * 1000),
      resolvedBy: 'self-healing',
    });

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agent.id,
      ruleId,
      firedAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000 + 20 * 60 * 1000),
      resolvedBy: 'manual',
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=agent')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.comparison.previous_avg_ms).toBeCloseTo(1_200_000, -2);
    expect(res.body.data.comparison.delta_pct).toBeCloseTo(-50, 1);
  });

  it('Desglose por agent incluye MTTR y conteo de alertas', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online', name: 'agent-a' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online', name: 'agent-b' });
    const ruleA = await seedAlertRule(pool, INTEG_TENANT_A, agentA.id, 'threshold', 'cpu.usage_percent');
    const ruleB = await seedAlertRule(pool, INTEG_TENANT_A, agentB.id, 'absence', 'heartbeat.missing');

    const now = new Date();
    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentA.id,
      ruleId: ruleA,
      firedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 10 * 60 * 1000),
      resolvedBy: 'self-healing',
    });
    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentB.id,
      ruleId: ruleB,
      firedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000 + 20 * 60 * 1000),
      resolvedBy: 'manual',
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=agent')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const rows = res.body.data.breakdown.rows;
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ agent_id: agentA.id, alert_count: 1 }),
        expect.objectContaining({ agent_id: agentB.id, alert_count: 1 }),
      ]),
    );
  });

  it('Desglose por runbook incluye ejecuciones, tasa de exito y tiempo medio', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookA = await seedRunbook(pool, INTEG_TENANT_A, 'Runbook A');
    const runbookB = await seedRunbook(pool, INTEG_TENANT_A, 'Runbook B');

    const now = new Date();
    await seedRunbookExecution(pool, {
      tenantId: INTEG_TENANT_A,
      runbookId: runbookA,
      agentId: agent.id,
      status: 'completed',
      startedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000),
      completedAt: new Date(now.getTime() - 3 * 60 * 60 * 1000 + 5 * 60 * 1000),
    });
    await seedRunbookExecution(pool, {
      tenantId: INTEG_TENANT_A,
      runbookId: runbookA,
      agentId: agent.id,
      status: 'failed',
      startedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      completedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 8 * 60 * 1000),
    });
    await seedRunbookExecution(pool, {
      tenantId: INTEG_TENANT_A,
      runbookId: runbookB,
      agentId: agent.id,
      status: 'completed',
      startedAt: new Date(now.getTime() - 1 * 60 * 60 * 1000),
      completedAt: new Date(now.getTime() - 1 * 60 * 60 * 1000 + 4 * 60 * 1000),
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=runbook')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const rows = res.body.data.breakdown.rows;
    const runbookRow = rows.find((row: { runbook_id: string }) => row.runbook_id === runbookA);
    expect(runbookRow.executions).toBe(2);
    expect(runbookRow.success_rate).toBeCloseTo(50, 1);
    expect(runbookRow.avg_duration_ms).toBeGreaterThan(0);
  });

  it('API: GET /metrics/operational/export?format=csv devuelve CSV detallado', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id, 'threshold', 'cpu.usage_percent');
    const now = new Date();
    const alertId = await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agent.id,
      ruleId,
      firedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 10 * 60 * 1000),
      resolvedBy: 'self-healing',
    });

    const res = await request(app)
      .get('/metrics/operational/export?period=7d&format=csv')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.text).toContain('alert_id');
    expect(res.text).toContain(alertId);
  });

  it('Los calculos usan timestamps reales de alerts y runbook_executions', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id, 'threshold', 'cpu.usage_percent');
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A, 'Runbook TS');
    const now = new Date();

    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agent.id,
      ruleId,
      firedAt: new Date(now.getTime() - 5 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 5 * 60 * 60 * 1000 + 15 * 60 * 1000),
      resolvedBy: 'manual',
    });

    await seedRunbookExecution(pool, {
      tenantId: INTEG_TENANT_A,
      runbookId,
      agentId: agent.id,
      status: 'completed',
      startedAt: new Date(now.getTime() - 4 * 60 * 60 * 1000),
      completedAt: new Date(now.getTime() - 4 * 60 * 60 * 1000 + 6 * 60 * 1000),
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=runbook')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    const runbookRow = res.body.data.breakdown.rows.find((row: { runbook_id: string }) => row.runbook_id === runbookId);
    expect(runbookRow.avg_duration_ms).toBeCloseTo(6 * 60 * 1000, -2);
  });

  it('RLS: tenant A no ve metricas del tenant B', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_B, { status: 'online' });
    const ruleA = await seedAlertRule(pool, INTEG_TENANT_A, agentA.id, 'threshold', 'cpu.usage_percent');
    const ruleB = await seedAlertRule(pool, INTEG_TENANT_B, agentB.id, 'threshold', 'cpu.usage_percent');

    const now = new Date();
    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentA.id,
      ruleId: ruleA,
      firedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 10 * 60 * 1000),
      resolvedBy: 'self-healing',
    });
    await seedResolvedAlert(pool, {
      tenantId: INTEG_TENANT_B,
      agentId: agentB.id,
      ruleId: ruleB,
      firedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000),
      resolvedAt: new Date(now.getTime() - 2 * 60 * 60 * 1000 + 30 * 60 * 1000),
      resolvedBy: 'manual',
    });

    const res = await request(app)
      .get('/metrics/operational?period=7d&group_by=agent')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.totals.alerts).toBe(1);
    expect(res.body.data.breakdown.rows).toHaveLength(1);
  });
});
