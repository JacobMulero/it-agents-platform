import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import request from 'supertest';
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
import { withTenantContext } from '../../db/tenant-context.js';
import { AlertEvaluationJob } from '../../services/alerts/alert-evaluation-job.js';
import { listAlertRules } from '../../repositories/alert-rules-repository.js';
import { findActiveAlertByRuleAndAgent, insertAlert } from '../../repositories/alerts-repository.js';
import { getAlertThresholdOverridesForAgent } from '../../services/groups/group-policy-service.js';

async function cleanupGroupsData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM agent_groups WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM groups WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM approval_requests WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostic_actions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM commands WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agent_metrics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

async function seedDiagnosticWithAction(pool: pg.Pool, tenantId: string, agentId: string) {
  const diagnosticRes = await pool.query<{ id: string }>(
    `INSERT INTO diagnostics (tenant_id, agent_id, trigger, status)
     VALUES ($1, $2, 'manual', 'completed')
     RETURNING id`,
    [tenantId, agentId],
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

async function seedMetric(pool: pg.Pool, tenantId: string, agentId: string, value: number) {
  await pool.query(
    `INSERT INTO agent_metrics
       (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
     VALUES ($1, $2, 'cpu.usage_percent', $3, '%', 'agent', '{}', '{}', NOW())`,
    [tenantId, agentId, value],
  );
}

describeIfDb('HIST-067: grupos de agents con politicas diferenciadas', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Groups Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Groups Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupGroupsData(pool, INTEG_TENANT_A);
    await cleanupGroupsData(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('API CRUD: POST/GET/PUT/DELETE /groups con name, description, tags y overrides', async () => {
    const createRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        name: 'Produccion',
        description: 'Critical systems',
        tags: ['prod', 'critical'],
        approval_policy_override: { mode: 'always-ask', default_timeout_minutes: 30 },
        alert_threshold_overrides: { cpu_threshold: 95 },
      });

    expect(createRes.status).toBe(201);
    expect(createRes.body.data.name).toBe('Produccion');
    expect(createRes.body.data.tags).toEqual(['prod', 'critical']);
    expect(createRes.body.data.approval_policy_override.mode).toBe('always-ask');
    expect(createRes.body.data.alert_threshold_overrides.cpu_threshold).toBe(95);

    const groupId = createRes.body.data.id as string;

    const listRes = await request(app)
      .get('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);

    const updateRes = await request(app)
      .put(`/groups/${groupId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Prod Updated', tags: ['prod'] });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.name).toBe('Prod Updated');
    expect(updateRes.body.data.tags).toEqual(['prod']);

    const deleteRes = await request(app)
      .delete(`/groups/${groupId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(deleteRes.status).toBe(204);

    const getRes = await request(app)
      .get(`/groups/${groupId}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(getRes.status).toBe(404);
  });

  it('API: POST /groups/:id/agents asigna multiples agents al grupo', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });

    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Staging', tags: ['staging'] });

    const groupId = groupRes.body.data.id as string;

    const assignRes = await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agentA.id, agentB.id] });

    expect(assignRes.status).toBe(201);

    const { rows } = await pool.query<{ agent_id: string }>(
      'SELECT agent_id FROM agent_groups WHERE tenant_id = $1 AND group_id = $2 ORDER BY agent_id',
      [INTEG_TENANT_A, groupId],
    );

    expect(rows.map((r) => r.agent_id).sort()).toEqual([agentA.id, agentB.id].sort());
  });

  it('API: DELETE /groups/:id/agents/:agent_id desasigna agent del grupo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Dev', tags: ['dev'] });

    const groupId = groupRes.body.data.id as string;

    await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agent.id] });

    const deleteRes = await request(app)
      .delete(`/groups/${groupId}/agents/${agent.id}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(deleteRes.status).toBe(204);

    const { rowCount } = await pool.query(
      'SELECT 1 FROM agent_groups WHERE tenant_id = $1 AND group_id = $2 AND agent_id = $3',
      [INTEG_TENANT_A, groupId, agent.id],
    );

    expect(rowCount).toBe(0);
  });

  it('Un agent puede pertenecer a multiples grupos simultaneamente', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const groupA = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Prod', tags: ['prod'] });

    const groupB = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Blue', tags: ['blue'] });

    const groupAId = groupA.body.data.id as string;
    const groupBId = groupB.body.data.id as string;

    await request(app)
      .post(`/groups/${groupAId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agent.id] });

    await request(app)
      .post(`/groups/${groupBId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agent.id] });

    const listRes = await request(app)
      .get('/agents')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    const agentRow = listRes.body.data.find((row: { id: string }) => row.id === agent.id);
    expect(agentRow.groups.map((g: { name: string }) => g.name).sort()).toEqual(['Blue', 'Prod'].sort());
  });

  it('approval_policy_override del grupo tiene precedencia sobre la policy del tenant', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const diagnosticId = await seedDiagnosticWithAction(pool, INTEG_TENANT_A, agent.id);

    await pool.query(
      `UPDATE tenants
       SET settings = jsonb_set(COALESCE(settings, '{}'), '{approval_policy}', $1::jsonb)
       WHERE id = $2`,
      [JSON.stringify({ mode: 'autonomous', default_timeout_minutes: 10 }), INTEG_TENANT_A],
    );

    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        name: 'Prod',
        tags: ['prod'],
        approval_policy_override: { mode: 'always-ask', default_timeout_minutes: 15 },
      });

    const groupId = groupRes.body.data.id as string;

    await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agent.id] });

    const res = await request(app)
      .post(`/diagnostics/${diagnosticId}/recommendations/0/execute`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_id: agent.id });

    expect(res.status).toBe(202);
    expect(res.body.data.status).toBe('approval_required');

    const approvals = await pool.query('SELECT id FROM approval_requests WHERE tenant_id = $1', [INTEG_TENANT_A]);
    expect(approvals.rows.length).toBe(1);
  });

  it('alert_threshold_overrides ajusta umbral de alertas para agents del grupo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agent.id);

    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        name: 'Prod',
        tags: ['prod'],
        alert_threshold_overrides: { cpu_threshold: 95 },
      });

    const groupId = groupRes.body.data.id as string;

    await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agent.id] });

    await seedMetric(pool, INTEG_TENANT_A, agent.id, 92);

    const job = new AlertEvaluationJob({
      listEnabledRules: () => listAlertRules(pool, INTEG_TENANT_A, { enabled: true }),
      queryMetrics: async (tenantId, agentId, metricName, _fromSeconds) => {
        const { rows } = await withTenantContext(pool, tenantId, (client) =>
          client.query<{ value: number; timestamp: string }>(
            `SELECT metric_value as value, collected_at::text as timestamp
             FROM agent_metrics
             WHERE agent_id = $1 AND metric_name = $2
             ORDER BY collected_at ASC`,
            [agentId, metricName],
          ),
        );
        return rows;
      },
      findActiveAlert: (tenantId, ruleIdArg, agentId) => findActiveAlertByRuleAndAgent(pool, tenantId, ruleIdArg, agentId),
      createAlert: (rule, agentId, value) => insertAlert(pool, rule.tenant_id, {
        tenant_id: rule.tenant_id,
        agent_id: agentId,
        rule_id: rule.id,
        severity: rule.severity,
        metric_name: rule.metric_name,
        metric_value: value,
        threshold_value: (rule.condition as { value: number }).value,
        message: 'auto',
      }),
      resolveAlert: async () => ({ id: 'unused' }),
      emitAlertFired: () => {},
      getAlertThresholdOverrides: (tenantId, agentId) => getAlertThresholdOverridesForAgent({ pool, tenantId, agentId }),
      logger: silentLogger,
    });

    await job.evaluate();

    const alerts = await pool.query('SELECT id FROM alerts WHERE tenant_id = $1 AND rule_id = $2', [INTEG_TENANT_A, ruleId]);
    expect(alerts.rows).toHaveLength(0);
  });

  it('API: POST /groups/:id/commands envia comando a todos los agents del grupo', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Ops', tags: ['ops'] });

    const groupId = groupRes.body.data.id as string;

    await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agentA.id, agentB.id] });

    const cmdRes = await request(app)
      .post(`/groups/${groupId}/commands`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ command: 'hostname' });

    expect([201, 207]).toContain(cmdRes.status);
    expect(cmdRes.body.data).toHaveLength(2);

    const commands = await pool.query('SELECT agent_id FROM commands WHERE tenant_id = $1', [INTEG_TENANT_A]);
    expect(commands.rows.map((r) => r.agent_id).sort()).toEqual([agentA.id, agentB.id].sort());
  });

  it('Filtrado por grupo en /agents, /alerts y /metrics/operational', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online', name: 'agent-a' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online', name: 'agent-b' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, agentA.id);

    await insertAlert(pool, INTEG_TENANT_A, {
      tenant_id: INTEG_TENANT_A,
      agent_id: agentA.id,
      rule_id: ruleId,
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 95,
      threshold_value: 90,
      message: 'CPU high',
    });

    await insertAlert(pool, INTEG_TENANT_A, {
      tenant_id: INTEG_TENANT_A,
      agent_id: agentB.id,
      rule_id: ruleId,
      severity: 'critical',
      metric_name: 'cpu.usage_percent',
      metric_value: 95,
      threshold_value: 90,
      message: 'CPU high',
    });

    await pool.query(
      `UPDATE alerts SET resolved_at = NOW(), status = 'resolved' WHERE tenant_id = $1`,
      [INTEG_TENANT_A],
    );

    const groupRes = await request(app)
      .post('/groups')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ name: 'Produccion', tags: ['prod'] });

    const groupId = groupRes.body.data.id as string;

    await request(app)
      .post(`/groups/${groupId}/agents`)
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({ agent_ids: [agentA.id] });

    const agentsRes = await request(app)
      .get('/agents?group=Produccion')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(agentsRes.status).toBe(200);
    expect(agentsRes.body.data).toHaveLength(1);
    expect(agentsRes.body.data[0].id).toBe(agentA.id);

    const alertsRes = await request(app)
      .get('/alerts?group=Produccion')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(alertsRes.status).toBe(200);
    expect(alertsRes.body.data).toHaveLength(1);
    expect(alertsRes.body.data[0].agent_id).toBe(agentA.id);

    const metricsRes = await request(app)
      .get('/metrics/operational?period=7d&group_by=agent&group=Produccion')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(metricsRes.status).toBe(200);
    const rows = metricsRes.body.data.breakdown.rows;
    expect(rows.every((row: { agent_id: string }) => row.agent_id === agentA.id)).toBe(true);
  });
});
