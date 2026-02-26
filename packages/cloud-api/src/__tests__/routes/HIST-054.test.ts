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
} from '../helpers/integration-setup.js';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import { createSelfHealingOrchestrator } from '../../services/self-healing/self-healing-orchestrator.js';
import { listAlertRules } from '../../repositories/alert-rules-repository.js';
import { findActiveAlertByRuleAndAgent, findAlertById, updateAlert } from '../../repositories/alerts-repository.js';
import { AlertEvaluationJob } from '../../services/alerts/alert-evaluation-job.js';

const NOW = new Date();

async function seedRunbook(pool: pg.Pool, tenantId: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO runbooks (tenant_id, name, description, steps, enabled)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id`,
    [
      tenantId,
      `Runbook ${Math.random().toString(36).slice(2)}`,
      'Auto-remediation runbook',
      JSON.stringify([
        {
          order: 1,
          name: 'Restart service',
          prompt: 'systemctl restart nginx',
          success_condition: 'exit_code == 0',
          on_failure: 'stop',
          max_retries: 0,
          timeout_seconds: 10,
          requires_approval: false,
          condition: { type: 'always' },
        },
      ]),
      true,
    ],
  );
  return rows[0].id;
}

async function seedAlertRule(
  pool: pg.Pool,
  tenantId: string,
  overrides: Partial<{ agent_id: string | null; remediation_runbook_id: string | null; remediation_policy: string; remediation_cooldown_minutes: number }> = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled,
        remediation_runbook_id, remediation_policy, remediation_cooldown_minutes)
     VALUES ($1, $2, $3, $4, 'threshold', $5, 60, 'critical', true, $6, $7, $8)
     RETURNING id`,
    [
      tenantId,
      overrides.agent_id ?? null,
      `Rule ${Math.random().toString(36).slice(2)}`,
      'cpu.usage_percent',
      JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
      overrides.remediation_runbook_id ?? null,
      overrides.remediation_policy ?? 'notify-only',
      overrides.remediation_cooldown_minutes ?? 30,
    ],
  );
  return rows[0].id;
}

async function seedAlert(
  pool: pg.Pool,
  input: { tenantId: string; agentId: string; ruleId: string; status?: string },
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alerts
       (tenant_id, agent_id, rule_id, severity, metric_name, metric_value, threshold_value, message, fired_at, status)
     VALUES ($1, $2, $3, 'critical', 'cpu.usage_percent', 95, 90, 'CPU high', $4, $5)
     RETURNING id`,
    [
      input.tenantId,
      input.agentId,
      input.ruleId,
      NOW,
      input.status ?? 'active',
    ],
  );
  return rows[0].id;
}

async function cleanupSelfHealing(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM self_healing_logs WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM self_healing_metrics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM approval_audit_logs WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM approval_requests WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbook_executions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM runbooks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

describeIfDb('HIST-054: self-healing orchestrator', () => {
  let pool: pg.Pool;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Self-Healing Tenant' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    await cleanupSelfHealing(pool, INTEG_TENANT_A);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('campo remediation_runbook_id existe y referencia runbooks (nullable)', async () => {
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);

    const { rows } = await pool.query<{ remediation_runbook_id: string | null }>(
      `INSERT INTO alert_rules
         (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled, remediation_runbook_id)
       VALUES ($1, $2, $3, $4, 'threshold', $5, 60, 'critical', true, $6)
       RETURNING remediation_runbook_id`,
      [
        INTEG_TENANT_A,
        null,
        'Rule with runbook',
        'cpu.usage_percent',
        JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
        runbookId,
      ],
    );

    expect(rows[0].remediation_runbook_id).toBe(runbookId);
  });

  it('campo remediation_policy existe con default notify-only', async () => {
    const { rows } = await pool.query<{ remediation_policy: string }>(
      `INSERT INTO alert_rules
         (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
       VALUES ($1, $2, $3, $4, 'threshold', $5, 60, 'critical', true)
       RETURNING remediation_policy`,
      [
        INTEG_TENANT_A,
        null,
        'Rule default policy',
        'cpu.usage_percent',
        JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
      ],
    );

    expect(rows[0].remediation_policy).toBe('notify-only');
  });

  it('auto-execute: ejecuta runbook automaticamente al disparar alerta', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-1',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const { rows } = await pool.query<{ id: string }>(
      'SELECT id FROM runbook_executions WHERE trigger_id = $1',
      [alertId],
    );

    expect(rows).toHaveLength(1);
  });

  it('require-approval: crea approval request y al aprobar ejecuta runbook', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'require-approval',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-2',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    const result = await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const approvalRows = await pool.query<{ id: string; context: { alert_id: string; runbook_id: string } }>(
      'SELECT id, context FROM approval_requests WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    expect(approvalRows.rows).toHaveLength(1);
    expect(approvalRows.rows[0].context.alert_id).toBe(alertId);
    expect(approvalRows.rows[0].context.runbook_id).toBe(runbookId);

    await orchestrator.handleApprovalDecision({
      tenantId: INTEG_TENANT_A,
      approvalRequestId: approvalRows.rows[0].id,
      decision: 'approved',
      decidedBy: '00000000-0000-0000-0000-000000000001',
    });

    const { rows } = await pool.query<{ id: string }>(
      'SELECT id FROM runbook_executions WHERE trigger_id = $1',
      [alertId],
    );

    expect(rows).toHaveLength(1);
    expect(result?.decision).toBe('approval_requested');
  });

  it('notify-only: sugiere runbook en notificacion sin ejecutar', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'notify-only',
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const executions = await pool.query('SELECT 1 FROM runbook_executions WHERE trigger_id = $1', [alertId]);
    expect(executions.rowCount ?? 0).toBe(0);

    const logs = await pool.query<{ decision: string; details: { runbook_id?: string } }>(
      'SELECT decision, details FROM self_healing_logs WHERE alert_id = $1',
      [alertId],
    );
    expect(logs.rows[0].decision).toBe('notify_only');
    expect(logs.rows[0].details.runbook_id).toBe(runbookId);
  });

  it('cooldown: evita ejecutar runbook si hubo ejecucion reciente', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 60,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    await pool.query(
      `INSERT INTO self_healing_metrics (tenant_id, rule_id, agent_id, executed_at, resolved, resolution_time_ms)
       VALUES ($1, $2, $3, NOW() - INTERVAL '10 minutes', false, NULL)`,
      [INTEG_TENANT_A, ruleId, agent.id],
    );

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const executions = await pool.query('SELECT 1 FROM runbook_executions WHERE trigger_id = $1', [alertId]);
    expect(executions.rowCount ?? 0).toBe(0);

    const logs = await pool.query<{ reason: string }>(
      'SELECT reason FROM self_healing_logs WHERE alert_id = $1',
      [alertId],
    );
    expect(logs.rows[0].reason).toBe('cooldown');
  });

  it('auto-resolve: alerta resuelta por self-healing en siguiente ciclo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      agent_id: agent.id,
      remediation_policy: 'notify-only',
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    await updateAlert(pool, INTEG_TENANT_A, alertId, { remediation_status: 'succeeded' });

    const job = new AlertEvaluationJob({
      listEnabledRules: () => listAlertRules(pool, INTEG_TENANT_A, { enabled: true }),
      queryMetrics: async () => [],
      findActiveAlert: (tenantId, ruleIdArg, agentId) => findActiveAlertByRuleAndAgent(pool, tenantId, ruleIdArg, agentId),
      createAlert: async () => ({ id: 'unused' }),
      resolveAlert: (alertIdArg, resolvedBy) => updateAlert(pool, INTEG_TENANT_A, alertIdArg, {
        status: 'resolved',
        resolved_at: new Date().toISOString(),
        resolved_by: resolvedBy ?? null,
      }),
      emitAlertFired: () => {},
      logger: silentLogger,
    });

    await job.evaluate();

    const updated = await findAlertById(pool, INTEG_TENANT_A, alertId);
    expect(updated?.status).toBe('resolved');
    expect(updated?.resolved_by).toBe('self-healing');
  });

  it('runbook failure: alerta queda activa con remediation_status failed', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-fail',
        output: 'error',
        exit_code: 1,
        status: 'failure',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const updated = await findAlertById(pool, INTEG_TENANT_A, alertId);
    expect(updated?.status).toBe('active');
    expect(updated?.remediation_status).toBe('failed');
    expect(updated?.remediation_error).toBeTruthy();
  });

  it('self-healing crea runbook_executions con trigger alert y trigger_id', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-3',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const { rows } = await pool.query<{ trigger: string; trigger_id: string }>(
      'SELECT trigger, trigger_id FROM runbook_executions WHERE trigger_id = $1',
      [alertId],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].trigger).toBe('alert');
    expect(rows[0].trigger_id).toBe(alertId);
  });

  it('API: PUT /alert-rules/:id acepta campos de remediacion', async () => {
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    const app = createApp(pool, { publishToServiceBus, logger: silentLogger });

    const res = await request(app)
      .put(`/alert-rules/${ruleId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        remediation_runbook_id: runbookId,
        remediation_policy: 'auto-execute',
        remediation_cooldown_minutes: 15,
      });

    expect(res.status).toBe(200);
    expect(res.body.data.remediation_runbook_id).toBe(runbookId);
    expect(res.body.data.remediation_policy).toBe('auto-execute');
    expect(res.body.data.remediation_cooldown_minutes).toBe(15);
  });

  it('log: registra decision de self-healing con razon', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-log',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const logs = await pool.query<{ decision: string; reason: string }>(
      'SELECT decision, reason FROM self_healing_logs WHERE alert_id = $1',
      [alertId],
    );

    expect(logs.rows[0].decision).toBe('executed');
    expect(logs.rows[0].reason).toBe('policy:auto-execute');
  });

  it('agent offline: no ejecuta self-healing y registra log', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const executions = await pool.query('SELECT 1 FROM runbook_executions WHERE trigger_id = $1', [alertId]);
    expect(executions.rowCount ?? 0).toBe(0);

    const logs = await pool.query<{ reason: string }>(
      'SELECT reason FROM self_healing_logs WHERE alert_id = $1',
      [alertId],
    );
    expect(logs.rows[0].reason).toBe('agent_offline');
  });

  it('escalation: incrementa failure count tras fallo de runbook', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });
    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-esc-1',
        output: 'error',
        exit_code: 1,
        status: 'failure',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const { rows } = await pool.query<{ remediation_failure_count: number }>(
      'SELECT remediation_failure_count FROM alert_rules WHERE id = $1',
      [ruleId],
    );
    expect(rows[0].remediation_failure_count).toBe(1);
  });

  it('escalation: resetea failure count tras ejecucion exitosa', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });

    // Pre-set failure count to 2
    await pool.query(
      'UPDATE alert_rules SET remediation_failure_count = 2 WHERE id = $1',
      [ruleId],
    );

    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-esc-ok',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    const { rows } = await pool.query<{ remediation_failure_count: number }>(
      'SELECT remediation_failure_count FROM alert_rules WHERE id = $1',
      [ruleId],
    );
    expect(rows[0].remediation_failure_count).toBe(0);
  });

  it('escalation: auto-deshabilita remediacion tras 3 fallos consecutivos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });

    const failingOrchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-esc-fail',
        output: 'error',
        exit_code: 1,
        status: 'failure',
      }),
    });

    // Execute 3 consecutive failures
    for (let i = 0; i < 3; i++) {
      const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });
      await failingOrchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });
    }

    const { rows } = await pool.query<{
      remediation_failure_count: number;
      remediation_policy: string;
      remediation_disabled_at: string | null;
    }>(
      'SELECT remediation_failure_count, remediation_policy, remediation_disabled_at FROM alert_rules WHERE id = $1',
      [ruleId],
    );

    expect(rows[0].remediation_failure_count).toBe(3);
    expect(rows[0].remediation_policy).toBe('notify-only');
    expect(rows[0].remediation_disabled_at).not.toBeNull();
  });

  it('escalation: tras auto-deshabilitacion, nuevas alertas se saltan remediacion', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const runbookId = await seedRunbook(pool, INTEG_TENANT_A);
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, {
      remediation_runbook_id: runbookId,
      remediation_policy: 'auto-execute',
      remediation_cooldown_minutes: 0,
    });

    // Simulate already-disabled rule
    await pool.query(
      `UPDATE alert_rules
       SET remediation_failure_count = 3,
           remediation_policy = 'notify-only',
           remediation_disabled_at = NOW()
       WHERE id = $1`,
      [ruleId],
    );

    const alertId = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agent.id, ruleId });

    const orchestrator = createSelfHealingOrchestrator({
      pool,
      publishToServiceBus,
      logger: silentLogger,
      commandExecutor: async () => ({
        command_id: 'cmd-should-not-run',
        output: 'ok',
        exit_code: 0,
        status: 'success',
      }),
    });

    const result = await orchestrator.handleAlertFired({ tenantId: INTEG_TENANT_A, alertId });

    expect(result?.decision).toBe('skipped');
    expect(result?.reason).toBe('remediation_disabled');

    // No runbook execution should have been created
    const executions = await pool.query('SELECT 1 FROM runbook_executions WHERE trigger_id = $1', [alertId]);
    expect(executions.rowCount ?? 0).toBe(0);
  });
});
