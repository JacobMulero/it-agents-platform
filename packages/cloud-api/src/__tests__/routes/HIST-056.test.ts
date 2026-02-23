import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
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
} from '../helpers/integration-setup.js';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import { processCommandResult } from '../../services/command-result-service.js';
import { appEvents } from '../../events/event-emitter.js';

async function cleanupDiagnosticsData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM diagnostic_actions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM approval_requests WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM commands WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agent_metrics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
    await client.query(`UPDATE tenants SET settings = '{}' WHERE id = $1`, [tenantId]);
  } finally {
    client.release();
  }
}

async function seedDiagnosticWithAction(pool: pg.Pool, tenantId: string, agentId: string, alertId?: string) {
  const diagnosticRes = await pool.query<{ id: string }>(
    `INSERT INTO diagnostics (tenant_id, agent_id, alert_id, trigger, status)
     VALUES ($1, $2, $3, 'manual', 'completed')
     RETURNING id`,
    [tenantId, agentId, alertId ?? null],
  );
  const diagnosticId = diagnosticRes.rows[0].id;

  await pool.query(
    `INSERT INTO diagnostic_actions
       (diagnostic_id, tenant_id, "order", description, command, risk_level, expected_outcome)
     VALUES ($1, $2, 0, $3, $4, $5, $6)`,
    [
      diagnosticId,
      tenantId,
      'Restart nginx',
      'systemctl restart nginx',
      'high',
      'Service should restart',
    ],
  );

  return diagnosticId;
}

async function seedAlertRule(pool: pg.Pool, tenantId: string, agentId: string) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
     VALUES ($1, $2, 'CPU High', 'cpu.usage_percent', 'threshold', $3, 60, 'critical', true)
     RETURNING id`,
    [
      tenantId,
      agentId,
      JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
    ],
  );
  return rows[0].id;
}

async function seedAlert(pool: pg.Pool, tenantId: string, agentId: string, ruleId: string) {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alerts
       (tenant_id, agent_id, rule_id, status, severity, metric_name, metric_value, threshold_value, message, fired_at)
     VALUES ($1, $2, $3, 'active', 'critical', 'cpu.usage_percent', 95, 90, 'CPU high', NOW())
     RETURNING id`,
    [tenantId, agentId, ruleId],
  );
  return rows[0].id;
}

async function seedMetrics(pool: pg.Pool, tenantId: string, agentId: string, value: number) {
  await pool.query(
    `INSERT INTO agent_metrics
       (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
     VALUES ($1, $2, 'cpu.usage_percent', $3, '%', 'agent', '{}', '{}', NOW())`,
    [tenantId, agentId, value],
  );
}

describeIfDb('HIST-056: acciones post-diagnostico automatizadas', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Diagnostics Tenant' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupDiagnosticsData(pool, INTEG_TENANT_A);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('POST /diagnostics/:id/recommendations/:index/execute encola comando con metadata y estado ejecutando', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const diagnosticId = await seedDiagnosticWithAction(pool, INTEG_TENANT_A, agent.id);

    const pre = await request(app)
      .get(`/diagnostics/${diagnosticId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(pre.status).toBe(200);
    expect(pre.body.actions[0].execution_status).toBe('pending');

    const res = await request(app)
      .post(`/diagnostics/${diagnosticId}/recommendations/0/execute`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_id: agent.id });

    expect(res.status).toBe(201);
    expect(res.body.data.command_id).toBeDefined();
    expect(res.body.data.status).toBe('executing');

    const commandId = res.body.data.command_id as string;

    const commandRows = await pool.query<{ metadata: { diagnostic_id: string; recommendation_index: number } }>(
      'SELECT metadata FROM commands WHERE id = $1',
      [commandId],
    );

    expect(commandRows.rows[0].metadata.diagnostic_id).toBe(diagnosticId);
    expect(commandRows.rows[0].metadata.recommendation_index).toBe(0);

    const actionRows = await pool.query<{ execution_status: string; command_id: string | null }>(
      'SELECT execution_status, command_id FROM diagnostic_actions WHERE diagnostic_id = $1 AND "order" = 0',
      [diagnosticId],
    );
    expect(actionRows.rows[0].execution_status).toBe('executing');
    expect(actionRows.rows[0].command_id).toBe(commandId);
  });

  it('crea approval request cuando la policy requiere aprobacion', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const diagnosticId = await seedDiagnosticWithAction(pool, INTEG_TENANT_A, agent.id);

    await pool.query(
      `UPDATE tenants
       SET settings = jsonb_set(COALESCE(settings, '{}'), '{approval_policy}', $1::jsonb)
       WHERE id = $2`,
      [JSON.stringify({ mode: 'always-ask', default_timeout_minutes: 30 }), INTEG_TENANT_A],
    );

    const res = await request(app)
      .post(`/diagnostics/${diagnosticId}/recommendations/0/execute`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_id: agent.id });

    expect(res.status).toBe(202);
    expect(res.body.data.approval_request_id).toBeDefined();
    expect(res.body.data.status).toBe('approval_required');

    const approvals = await pool.query<{ id: string; context: { diagnostic_id: string } }>(
      'SELECT id, context FROM approval_requests WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(approvals.rows).toHaveLength(1);
    expect(approvals.rows[0].context.diagnostic_id).toBe(diagnosticId);

    const commands = await pool.query('SELECT id FROM commands WHERE tenant_id = $1', [INTEG_TENANT_A]);
    expect(commands.rows).toHaveLength(0);
  });

  it('almacena recommendation_result, calcula effectiveness y emite evento tras ejecucion', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id);
    const alertId = await seedAlert(pool, INTEG_TENANT_A, agent.id, ruleId);
    const diagnosticId = await seedDiagnosticWithAction(pool, INTEG_TENANT_A, agent.id, alertId);

    const execRes = await request(app)
      .post(`/diagnostics/${diagnosticId}/recommendations/0/execute`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_id: agent.id });

    const commandId = execRes.body.data.command_id as string;

    await seedMetrics(pool, INTEG_TENANT_A, agent.id, 10);

    const eventSpy = vi.fn();
    appEvents.on('recommendation_executed', eventSpy);

    let evaluationPromise: Promise<void> | null = null;

    await processCommandResult(
      {
        command_id: commandId,
        agent_id: agent.id,
        status: 'success',
        output: 'ok',
        exit_code: 0,
        started_at: '2026-02-22T10:00:00Z',
        completed_at: '2026-02-22T10:00:01Z',
        duration_ms: 1000,
      },
      {
        pool,
        logger: silentLogger,
        recommendationEvaluationDelayMs: 0,
        scheduleRecommendationEvaluation: (fn) => {
          evaluationPromise = fn();
        },
      },
    );

    if (evaluationPromise) {
      await evaluationPromise;
    }

    const diagRows = await pool.query<{ recommendation_result: Array<{ command_id: string }> }>(
      'SELECT recommendation_result FROM diagnostics WHERE id = $1',
      [diagnosticId],
    );

    expect(Array.isArray(diagRows.rows[0].recommendation_result)).toBe(true);
    expect(diagRows.rows[0].recommendation_result[0].command_id).toBe(commandId);

    const actionRows = await pool.query<{ execution_status: string; effectiveness: string | null }>(
      'SELECT execution_status, effectiveness FROM diagnostic_actions WHERE diagnostic_id = $1 AND "order" = 0',
      [diagnosticId],
    );

    expect(actionRows.rows[0].execution_status).toBe('completed');
    expect(actionRows.rows[0].effectiveness).toBe('resolved');

    expect(eventSpy).toHaveBeenCalled();
    appEvents.off('recommendation_executed', eventSpy);
  });

  it('marca la recomendacion como fallida si el comando falla', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const diagnosticId = await seedDiagnosticWithAction(pool, INTEG_TENANT_A, agent.id);

    const execRes = await request(app)
      .post(`/diagnostics/${diagnosticId}/recommendations/0/execute`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_id: agent.id });

    const commandId = execRes.body.data.command_id as string;

    await processCommandResult(
      {
        command_id: commandId,
        agent_id: agent.id,
        status: 'failure',
        output: 'error',
        exit_code: 1,
        started_at: '2026-02-22T10:00:00Z',
        completed_at: '2026-02-22T10:00:01Z',
        duration_ms: 1000,
      },
      {
        pool,
        logger: silentLogger,
        recommendationEvaluationDelayMs: 0,
        scheduleRecommendationEvaluation: () => {},
      },
    );

    const actionRows = await pool.query<{ execution_status: string }>(
      'SELECT execution_status FROM diagnostic_actions WHERE diagnostic_id = $1 AND "order" = 0',
      [diagnosticId],
    );

    expect(actionRows.rows[0].execution_status).toBe('failed');
  });
});
