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
import {
  ensureInventoryScheduledTask,
  ingestInventorySnapshot,
  type InventoryIngestionResult,
} from '../../services/inventory/inventory-service.js';
import type { InventorySnapshotData } from '@it-agents/shared';

const BASE_SNAPSHOT: InventorySnapshotData = {
  packages: [
    { name: 'nginx', version: '1.0.0', source: 'apt' },
    { name: 'curl', version: '8.0.0', source: 'apt' },
  ],
  services: [
    { name: 'nginx', state: 'running', enabled: true },
  ],
  ports: [
    { protocol: 'tcp', port: 80, process: 'nginx' },
  ],
  users: [
    { username: 'root', last_login: '2026-02-20T10:00:00Z' },
  ],
  certificates: [
    { subject: 'CN=example.com', expires_at: '2026-03-10T00:00:00Z', issuer: 'Example CA' },
  ],
};

const UPDATED_SNAPSHOT: InventorySnapshotData = {
  packages: [
    { name: 'nginx', version: '1.1.0', source: 'apt' },
    { name: 'git', version: '2.0.0', source: 'apt' },
  ],
  services: [
    { name: 'nginx', state: 'stopped', enabled: false },
  ],
  ports: [
    { protocol: 'tcp', port: 443, process: 'nginx' },
  ],
  users: [
    { username: 'root', last_login: '2026-02-20T10:00:00Z' },
  ],
  certificates: [
    { subject: 'CN=example.com', expires_at: '2026-03-10T00:00:00Z', issuer: 'Example CA' },
  ],
};

async function cleanupInventoryData(pool: pg.Pool, tenantId: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM inventory_changes WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM inventory_snapshots WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM scheduled_tasks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

describeIfDb('HIST-058: inventario automatico de software y servicios', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Inventory Tenant' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupInventoryData(pool, INTEG_TENANT_A);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('crea tarea programada de inventario con default 24h y prompt completo', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ensureInventoryScheduledTask(
      { pool, publishToServiceBus, logger: silentLogger },
      { tenantId: INTEG_TENANT_A, agentId: agent.id },
    );

    const { rows } = await pool.query<{ schedule_type: string; schedule_value: string; prompt: string }>(
      'SELECT schedule_type, schedule_value, prompt FROM scheduled_tasks WHERE tenant_id = $1 AND agent_id = $2',
      [INTEG_TENANT_A, agent.id],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].schedule_type).toBe('every');
    expect(rows[0].schedule_value).toBe('24 hours');
    expect(rows[0].prompt).toContain('paquetes instalados');
    expect(rows[0].prompt).toContain('servicios');
    expect(rows[0].prompt).toContain('puertos');
    expect(rows[0].prompt).toContain('usuarios');
    expect(rows[0].prompt).toContain('certificados');
  });

  it('permite configurar la periodicidad del inventario via tenant settings', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await pool.query(
      `UPDATE tenants
       SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{inventory_interval_hours}', '12'::jsonb)
       WHERE id = $1`,
      [INTEG_TENANT_A],
    );

    await ensureInventoryScheduledTask(
      { pool, publishToServiceBus, logger: silentLogger },
      { tenantId: INTEG_TENANT_A, agentId: agent.id },
    );

    const { rows } = await pool.query<{ schedule_value: string }>(
      'SELECT schedule_value FROM scheduled_tasks WHERE tenant_id = $1 AND agent_id = $2',
      [INTEG_TENANT_A, agent.id],
    );

    expect(rows).toHaveLength(1);
    expect(rows[0].schedule_value).toBe('12 hours');
  });

  it('ingesta snapshots y calcula diff de paquetes/servicios/puertos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const result = await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T11:00:00Z',
        snapshot: UPDATED_SNAPSHOT,
      },
    );

    const changes = (result as InventoryIngestionResult).changes;

    expect(changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ item_type: 'package', change_type: 'added', item_name: 'git' }),
        expect.objectContaining({ item_type: 'package', change_type: 'removed', item_name: 'curl' }),
        expect.objectContaining({ item_type: 'package', change_type: 'updated', item_name: 'nginx' }),
        expect.objectContaining({ item_type: 'service', change_type: 'changed', item_name: 'nginx' }),
        expect.objectContaining({ item_type: 'port', change_type: 'opened', item_name: 'tcp:443' }),
        expect.objectContaining({ item_type: 'port', change_type: 'closed', item_name: 'tcp:80' }),
      ]),
    );

    const { rows } = await pool.query<{ change_type: string }>(
      'SELECT change_type FROM inventory_changes WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows.length).toBeGreaterThanOrEqual(6);
  });

  it('envio incremental: no almacena snapshot si no hay cambios significativos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    const result = await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T11:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    expect(result.stored).toBe(false);
    expect(result.changes).toHaveLength(0);

    const { rows } = await pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM inventory_snapshots WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );
    expect(rows[0].count).toBe(1);
  });

  it('API: GET /agents/:id/inventory devuelve snapshot mas reciente con summary', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T11:00:00Z',
        snapshot: UPDATED_SNAPSHOT,
      },
    );

    const res = await request(app)
      .get(`/agents/${agent.id}/inventory`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.snapshot.packages).toHaveLength(2);
    expect(res.body.data.snapshot.packages[0].name).toBe('nginx');
    expect(res.body.data.summary.packages).toBe(2);
    expect(res.body.data.summary.ports).toBe(1);
  });

  it('API: GET /agents/:id/inventory/history devuelve historial de cambios', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T11:00:00Z',
        snapshot: UPDATED_SNAPSHOT,
      },
    );

    const res = await request(app)
      .get(`/agents/${agent.id}/inventory/history?limit=5`)
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThan(0);
    expect(res.body.meta.total).toBeGreaterThan(0);
    expect(res.body.data[0].item_type).toBeDefined();
  });

  it('API: GET /inventory/search?package=nginx busca en todo el tenant', async () => {
    const agentA = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });
    const agentB = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agentA.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agentB.id,
        collected_at: '2026-02-22T10:05:00Z',
        snapshot: {
          ...BASE_SNAPSHOT,
          services: [{ name: 'nginx', state: 'running', enabled: true }],
        },
      },
    );

    const res = await request(app)
      .get('/inventory/search?package=nginx')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(res.status).toBe(200);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
    expect(res.body.data[0].item_name).toContain('nginx');
  });

  it('alert rules de inventario disparan alertas por software, certificados y puertos', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    const rules = [
      {
        metric_name: 'inventory.package',
        condition: { inventory_type: 'package_detected', package_name: 'git' },
        name: 'Software detectado',
      },
      {
        metric_name: 'inventory.certificate',
        condition: { inventory_type: 'certificate_expiring', days: 30 },
        name: 'Cert expira',
      },
      {
        metric_name: 'inventory.port',
        condition: { inventory_type: 'port_opened', port: 443, protocol: 'tcp' },
        name: 'Puerto abierto',
      },
    ];

    for (const rule of rules) {
      await pool.query(
        `INSERT INTO alert_rules
           (tenant_id, agent_id, name, metric_name, type, condition, duration_seconds, severity, enabled)
         VALUES ($1, $2, $3, $4, 'change', $5, 60, 'warning', true)`,
        [
          INTEG_TENANT_A,
          null,
          rule.name,
          rule.metric_name,
          JSON.stringify(rule.condition),
        ],
      );
    }

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T10:00:00Z',
        snapshot: BASE_SNAPSHOT,
      },
    );

    await ingestInventorySnapshot(
      { pool, logger: silentLogger },
      {
        tenant_id: INTEG_TENANT_A,
        agent_id: agent.id,
        collected_at: '2026-02-22T11:00:00Z',
        snapshot: UPDATED_SNAPSHOT,
      },
    );

    const { rows } = await pool.query<{ count: number }>(
      'SELECT COUNT(*)::int AS count FROM alerts WHERE tenant_id = $1',
      [INTEG_TENANT_A],
    );

    expect(rows[0].count).toBeGreaterThanOrEqual(3);
  });

  it('RLS habilitado en tablas inventory_snapshots e inventory_changes', async () => {
    const { rows } = await pool.query<{ relname: string; relrowsecurity: boolean; relforcerowsecurity: boolean }>(
      `SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
       FROM pg_class c
       WHERE c.relname IN ('inventory_snapshots', 'inventory_changes')`,
    );

    const rowByName = Object.fromEntries(rows.map((row) => [row.relname, row]));
    expect(rowByName.inventory_snapshots?.relrowsecurity).toBe(true);
    expect(rowByName.inventory_snapshots?.relforcerowsecurity).toBe(true);
    expect(rowByName.inventory_changes?.relrowsecurity).toBe(true);
    expect(rowByName.inventory_changes?.relforcerowsecurity).toBe(true);

    const policies = await pool.query<{ policyname: string; tablename: string }>(
      `SELECT policyname, tablename FROM pg_policies WHERE tablename IN ('inventory_snapshots', 'inventory_changes')`,
    );

    const policyNames = policies.rows.map((row) => `${row.tablename}:${row.policyname}`);
    expect(policyNames).toContain('inventory_snapshots:tenant_isolation');
    expect(policyNames).toContain('inventory_changes:tenant_isolation');
  });
});
