import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import pg from 'pg';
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
import { correlateIncidents } from '../../services/incidents/incident-correlation-service.js';
import { listIncidents, findIncidentById } from '../../repositories/incidents-repository.js';
import type { AlertSeverity } from '@it-agents/shared';

const NOW = new Date();

async function seedAlertRule(
  pool: pg.Pool,
  tenantId: string,
  overrides: Partial<{ metric_name: string; severity: AlertSeverity }> = {},
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alert_rules
       (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
     VALUES ($1, $2, $3, $4, 'threshold', $5, 60, $6, true)
     RETURNING id`,
    [
      tenantId,
      null,
      'Rule ' + Math.random().toString(36).slice(2),
      overrides.metric_name ?? 'cpu.usage_percent',
      JSON.stringify({ type: 'threshold', operator: '>', value: 90 }),
      overrides.severity ?? 'critical',
    ],
  );
  return rows[0].id;
}

async function seedAlert(
  pool: pg.Pool,
  input: {
    tenantId: string;
    agentId: string;
    ruleId: string;
    severity?: AlertSeverity;
    metricName?: string;
    firedAt?: Date;
    status?: string;
  },
): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO alerts
       (tenant_id, agent_id, rule_id, severity, metric_name, metric_value, threshold_value, message, fired_at, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      input.tenantId,
      input.agentId,
      input.ruleId,
      input.severity ?? 'critical',
      input.metricName ?? 'cpu.usage_percent',
      95,
      90,
      'CPU high',
      input.firedAt ?? new Date(),
      input.status ?? 'active',
    ],
  );
  return rows[0].id;
}

describeIfDb('HIST-055: incident correlation', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Incident Tenant' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });

    const client = await pool.connect();
    try {
      await client.query('DELETE FROM incidents WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM alerts WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM agents WHERE tenant_id = $1', [INTEG_TENANT_A]);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('crea incidente cuando 2+ alertas comparten metric_name y severity en ventana', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId, firedAt: NOW });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId, firedAt: new Date(NOW.getTime() + 60_000) });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const incidents = await listIncidents(pool, INTEG_TENANT_A);
    expect(incidents.rows).toHaveLength(1);
    expect(incidents.rows[0].status).toBe('active');
  });

  it('incidente contiene campos requeridos', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const incidents = await listIncidents(pool, INTEG_TENANT_A);
    const incident = incidents.rows[0];

    expect(incident.id).toBeDefined();
    expect(incident.tenant_id).toBe(INTEG_TENANT_A);
    expect(incident.title).toBeDefined();
    expect(incident.severity).toBe('critical');
    expect(['active', 'resolved', 'acknowledged']).toContain(incident.status);
    expect(Array.isArray(incident.alert_ids)).toBe(true);
    expect(Array.isArray(incident.agent_ids)).toBe(true);
    expect(incident.correlation_reason).toBeDefined();
    expect(incident.created_at).toBeDefined();
    expect(incident.resolved_at).toBeNull();
  });

  it('vincula alertas con incident_id al crear incidente', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    const alertA = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    const alertB = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const { rows } = await pool.query<{ incident_id: string | null }>(
      'SELECT incident_id FROM alerts WHERE id IN ($1, $2) ORDER BY id',
      [alertA, alertB],
    );

    expect(rows[0].incident_id).toBeDefined();
    expect(rows[1].incident_id).toBeDefined();
    expect(rows[0].incident_id).toBe(rows[1].incident_id);
  });

  it('anade nuevas alertas a incidente activo existente', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentC = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);
    const initial = await listIncidents(pool, INTEG_TENANT_A);
    const incidentId = initial.rows[0].id;

    const newAlertId = await seedAlert(pool, {
      tenantId: INTEG_TENANT_A,
      agentId: agentC.id,
      ruleId,
      firedAt: new Date(NOW.getTime() + 2 * 60_000),
    });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const updated = await findIncidentById(pool, INTEG_TENANT_A, incidentId);
    expect(updated?.alert_ids).toContain(newAlertId);
    expect(updated?.agent_ids).toContain(agentC.id);
    const after = await listIncidents(pool, INTEG_TENANT_A);
    expect(after.rows).toHaveLength(1);
  });

  it('auto-resuelve incidente cuando todas las alertas se resuelven', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    const alertA = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    const alertB = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    await pool.query('UPDATE alerts SET status = $1, resolved_at = NOW() WHERE id IN ($2, $3)', [
      'resolved',
      alertA,
      alertB,
    ]);

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const incidents = await listIncidents(pool, INTEG_TENANT_A, { status: 'resolved' });
    expect(incidents.rows).toHaveLength(1);
    expect(incidents.rows[0].resolved_at).toBeTruthy();
  });

  it('GET /incidents filtra por status, severity y fecha', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A, { severity: 'warning' });

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId, severity: 'warning' });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId, severity: 'warning' });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const res = await request(app)
      .get('/incidents?status=active&severity=warning&created_after=2026-02-20T00:00:00Z')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].severity).toBe('warning');
  });

  it('GET /incidents/:id devuelve detalle con alertas, agentes y timeline', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const incidents = await listIncidents(pool, INTEG_TENANT_A);

    const res = await request(app)
      .get(`/incidents/${incidents.rows[0].id}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.alerts).toHaveLength(2);
    expect(res.body.data.agents.length).toBeGreaterThan(0);
    expect(res.body.data.timeline.length).toBeGreaterThan(0);
  });

  it('POST /incidents/:id/acknowledge cambia status a acknowledged', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    await correlateIncidents({ pool, logger: silentLogger }, INTEG_TENANT_A);

    const incidents = await listIncidents(pool, INTEG_TENANT_A);

    const res = await request(app)
      .post(`/incidents/${incidents.rows[0].id}/acknowledge`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('acknowledged');
  });

  it('suprime notificaciones individuales al crear incidente', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const ruleId = await seedAlertRule(pool, INTEG_TENANT_A);

    const alertA = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentA.id, ruleId });
    const alertB = await seedAlert(pool, { tenantId: INTEG_TENANT_A, agentId: agentB.id, ruleId });

    const suppressed: string[][] = [];

    await correlateIncidents(
      {
        pool,
        logger: silentLogger,
        suppressAlertNotifications: (_tenantId, alertIds) => {
          suppressed.push(alertIds);
        },
      },
      INTEG_TENANT_A,
    );

    expect(suppressed.length).toBe(1);
    expect(suppressed[0]).toEqual(expect.arrayContaining([alertA, alertB]));
  });
});
