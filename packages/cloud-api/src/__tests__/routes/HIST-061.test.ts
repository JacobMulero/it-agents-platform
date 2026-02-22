import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import request from 'supertest';
import { createApp } from '../../server.js';
import { describeIfDb } from '../helpers/db-availability.js';
import {
  setupIntegrationDb,
  seedTenant,
  cleanupTenant,
  silentLogger,
  createMockPublish,
  INTEG_TENANT_A,
  INTEG_TENANT_B,
} from '../helpers/integration-setup.js';
import { withTenantContext } from '../../db/tenant-context.js';
import { getAuditLogRetentionDays } from '../../services/audit-log-service.js';
import { runAuditLogRetention } from '../../jobs/audit-log-retention-job.js';

const REQUIRED_COLUMNS = [
  'id',
  'tenant_id',
  'timestamp',
  'actor_type',
  'actor_id',
  'action',
  'resource_type',
  'resource_id',
  'details',
  'ip_address',
  'user_agent',
];

const REQUIRED_ACTIONS = [
  'user_login',
  'user_logout',
  'command_sent',
  'command_executed',
  'approval_requested',
  'approval_decided',
  'alert_fired',
  'alert_resolved',
  'diagnostic_requested',
  'self_healing_executed',
  'config_changed',
  'agent_registered',
  'agent_deleted',
  'runbook_executed',
  'user_created',
  'user_deleted',
  'role_changed',
];

async function insertAuditLog(
  pool: pg.Pool,
  tenantId: string,
  overrides: Partial<{
    timestamp: string;
    actor_type: string;
    actor_id: string | null;
    action: string;
    resource_type: string;
    resource_id: string | null;
    details: Record<string, unknown>;
    ip_address: string | null;
    user_agent: string | null;
  }> = {},
): Promise<{ id: string }> {
  const base = {
    timestamp: new Date().toISOString(),
    actor_type: 'user',
    actor_id: null,
    action: 'command_sent',
    resource_type: 'command',
    resource_id: null,
    details: { note: 'test' },
    ip_address: '127.0.0.1',
    user_agent: 'vitest',
    ...overrides,
  };

  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ id: string }>(
      `INSERT INTO audit_log
         (tenant_id, timestamp, actor_type, actor_id, action, resource_type, resource_id, details, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        tenantId,
        base.timestamp,
        base.actor_type,
        base.actor_id,
        base.action,
        base.resource_type,
        base.resource_id,
        JSON.stringify(base.details),
        base.ip_address,
        base.user_agent,
      ],
    );
    return rows[0];
  });
}

async function cleanupAuditLogs(pool: pg.Pool, tenantId: string): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query("SET LOCAL app.audit_cleanup = 'true'");
    await client.query('DELETE FROM audit_log WHERE tenant_id = $1', [tenantId]);
  });
}

describeIfDb('HIST-061: audit log y compliance report', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Audit Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Audit Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupAuditLogs(pool, INTEG_TENANT_A);
    await cleanupAuditLogs(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Tabla audit_log contiene columnas requeridas (append-only)', async () => {
    const { rows } = await pool.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'audit_log'`,
    );
    const columns = rows.map((r) => r.column_name);

    for (const col of REQUIRED_COLUMNS) {
      expect(columns).toContain(col);
    }
  });

  it('Enum audit_action contiene todos los eventos requeridos', async () => {
    const { rows } = await pool.query<{ enumlabel: string }>(
      `SELECT e.enumlabel
       FROM pg_enum e
       JOIN pg_type t ON t.oid = e.enumtypid
       WHERE t.typname = 'audit_action'
       ORDER BY e.enumsortorder`,
    );
    const values = rows.map((r) => r.enumlabel);
    for (const action of REQUIRED_ACTIONS) {
      expect(values).toContain(action);
    }
  });

  it('La tabla audit_log bloquea UPDATE y DELETE (append-only)', async () => {
    const row = await insertAuditLog(pool, INTEG_TENANT_A, { action: 'user_login' });

    await expect(
      withTenantContext(pool, INTEG_TENANT_A, async (client) => {
        await client.query(`UPDATE audit_log SET action = 'user_logout' WHERE id = $1`, [row.id]);
      }),
    ).rejects.toThrow();

    await expect(
      withTenantContext(pool, INTEG_TENANT_A, async (client) => {
        await client.query(`DELETE FROM audit_log WHERE id = $1`, [row.id]);
      }),
    ).rejects.toThrow();
  });

  it('API: GET /audit-log aplica filtros y paginacion', async () => {
    const now = new Date();
    await insertAuditLog(pool, INTEG_TENANT_A, {
      timestamp: new Date(now.getTime() - 60_000).toISOString(),
      action: 'command_sent',
      resource_type: 'command',
    });
    await insertAuditLog(pool, INTEG_TENANT_A, {
      timestamp: new Date(now.getTime() - 30_000).toISOString(),
      action: 'config_changed',
      resource_type: 'tenant',
    });
    await insertAuditLog(pool, INTEG_TENANT_B, {
      action: 'command_sent',
      resource_type: 'command',
    });

    const from = new Date(now.getTime() - 120_000).toISOString();
    const to = new Date(now.getTime() - 10_000).toISOString();

    const res = await request(app)
      .get(`/audit-log?action=command_sent&resource_type=command&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&limit=1&offset=0`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].action).toBe('command_sent');
    expect(res.body.meta.total).toBe(1);
  });

  it('API: GET /audit-log respeta aislamiento RLS por tenant', async () => {
    await insertAuditLog(pool, INTEG_TENANT_A, { action: 'user_login', resource_type: 'user' });
    await insertAuditLog(pool, INTEG_TENANT_B, { action: 'user_login', resource_type: 'user' });

    const res = await request(app)
      .get('/audit-log?action=user_login')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].tenant_id).toBe(INTEG_TENANT_A);
  });

  it('API: GET /audit-log/export soporta csv y json', async () => {
    const from = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    await insertAuditLog(pool, INTEG_TENANT_A, { action: 'command_executed', resource_type: 'command' });

    const csvRes = await request(app)
      .get(`/audit-log/export?format=csv&from=${encodeURIComponent(from)}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('action');

    const jsonRes = await request(app)
      .get(`/audit-log/export?format=json&from=${encodeURIComponent(from)}`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(jsonRes.status).toBe(200);
    expect(Array.isArray(jsonRes.body)).toBe(true);
  });

  it('API: GET /compliance/report?period=monthly devuelve informe pre-formateado', async () => {
    await insertAuditLog(pool, INTEG_TENANT_A, { action: 'alert_fired', resource_type: 'alert' });
    await insertAuditLog(pool, INTEG_TENANT_A, {
      action: 'alert_resolved',
      resource_type: 'alert',
      details: { response_time_ms: 120000 },
    });
    await insertAuditLog(pool, INTEG_TENANT_A, {
      action: 'self_healing_executed',
      resource_type: 'runbook',
      details: { justification: 'auto remediation' },
    });
    await insertAuditLog(pool, INTEG_TENANT_A, { action: 'config_changed', resource_type: 'tenant' });

    const res = await request(app)
      .get('/compliance/report?period=monthly')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.report).toContain('Resumen de incidentes');
    expect(res.body.data.report).toContain('Tiempos de respuesta');
    expect(res.body.data.report).toContain('Acciones IA');
    expect(res.body.data.report).toContain('Cambios de configuracion');
  });

  it('Retencion configurable: default 365 y minimo 365', async () => {
    const defaultRetention = await getAuditLogRetentionDays(pool, INTEG_TENANT_A);
    expect(defaultRetention).toBe(365);

    await pool.query(
      `UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{audit_log_retention_days}', '180'::jsonb)
       WHERE id = $1`,
      [INTEG_TENANT_A],
    );

    const clampedRetention = await getAuditLogRetentionDays(pool, INTEG_TENANT_A);
    expect(clampedRetention).toBe(365);
  });

  it('Job de limpieza elimina registros antiguos segun retencion', async () => {
    const oldDate = new Date(Date.now() - 366 * 24 * 60 * 60 * 1000).toISOString();
    const recentDate = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    await insertAuditLog(pool, INTEG_TENANT_A, { timestamp: oldDate, action: 'user_login' });
    await insertAuditLog(pool, INTEG_TENANT_A, { timestamp: recentDate, action: 'user_login' });

    const result = await runAuditLogRetention({ pool, logger: silentLogger });

    expect(result.deleted).toBeGreaterThanOrEqual(1);

    const res = await request(app)
      .get('/audit-log?action=user_login')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
  });

  it('Indices para fecha, actor y action existen en audit_log', async () => {
    const { rows } = await pool.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'audit_log'`,
    );
    const names = rows.map((r) => r.indexname);
    expect(names).toContain('idx_audit_log_tenant_timestamp');
    expect(names).toContain('idx_audit_log_tenant_actor');
    expect(names).toContain('idx_audit_log_tenant_action');
  });
});
