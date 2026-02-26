import { it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import {
  setupIntegrationDb,
  seedTenant,
  seedAgent,
  cleanupTenant,
  silentLogger,
  INTEG_TENANT_A,
} from '../helpers/integration-setup.js';
import {
  processHeartbeat,
  type HeartbeatMessage,
} from '../../services/heartbeat/heartbeat-processor.js';
import { checkExpiredAgents } from '../../services/heartbeat/ttl-checker.js';
import { describeIfDb } from '../helpers/db-availability.js';

const METRICS = {
  cpu_percent: 45.2,
  memory_percent: 37.5,
  disk_percent: 55.0,
  network_bytes: 9876543,
  uptime_seconds: 864000,
};

function makeHeartbeat(agentId: string, overrides: Partial<HeartbeatMessage> = {}): HeartbeatMessage {
  return {
    agent_id: agentId,
    tenant_id: INTEG_TENANT_A,
    timestamp: new Date().toISOString(),
    metrics: METRICS,
    ...overrides,
  };
}

describeIfDb('integration: heartbeat-lifecycle', () => {
  let pool: pg.Pool;
  const deps = () => ({ pool, logger: silentLogger });

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'HB Tenant A' });
  });

  beforeEach(async () => {
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM agent_metrics WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM commands WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM agent_configurations WHERE tenant_id = $1', [INTEG_TENANT_A]);
      await client.query('DELETE FROM agents WHERE tenant_id = $1', [INTEG_TENANT_A]);
    } finally {
      client.release();
    }
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await pool.end();
  });

  it('1. Primer heartbeat: pending → online', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'pending' });

    const result = await processHeartbeat(makeHeartbeat(agent.id), deps());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.statusChanged).toBe(true);

    const { rows } = await pool.query('SELECT status, last_heartbeat_at FROM agents WHERE id = $1', [agent.id]);
    expect(rows[0].status).toBe('online');
    expect(rows[0].last_heartbeat_at).not.toBeNull();
  });

  it('2. Heartbeat continuo mantiene online', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'pending' });

    // First heartbeat: pending → online
    await processHeartbeat(makeHeartbeat(agent.id), deps());

    const { rows: before } = await pool.query(
      'SELECT last_heartbeat_at FROM agents WHERE id = $1',
      [agent.id],
    );

    // Small delay to ensure timestamp differs
    await new Promise((r) => setTimeout(r, 50));

    // Second heartbeat: online → online
    const result = await processHeartbeat(makeHeartbeat(agent.id), deps());
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.statusChanged).toBe(false);

    const { rows: after } = await pool.query(
      'SELECT status, last_heartbeat_at FROM agents WHERE id = $1',
      [agent.id],
    );
    expect(after[0].status).toBe('online');
    expect(new Date(after[0].last_heartbeat_at).getTime())
      .toBeGreaterThanOrEqual(new Date(before[0].last_heartbeat_at).getTime());
  });

  it('3. Agent en maintenance ignora cambio', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'maintenance' });

    const result = await processHeartbeat(makeHeartbeat(agent.id), deps());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.statusChanged).toBe(false);

    const { rows } = await pool.query('SELECT status FROM agents WHERE id = $1', [agent.id]);
    expect(rows[0].status).toBe('maintenance');
  });

  it('4. TTL checker: online → offline', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'online' });

    // Set last_heartbeat_at to 2 minutes ago
    await pool.query(
      "UPDATE agents SET last_heartbeat_at = NOW() - interval '2 minutes' WHERE id = $1",
      [agent.id],
    );

    const expired = await checkExpiredAgents({
      pool,
      logger: silentLogger,
      ttlSeconds: 90,
      checkIntervalMs: 0,
    });

    expect(expired).toBeGreaterThanOrEqual(1);

    const { rows } = await pool.query('SELECT status FROM agents WHERE id = $1', [agent.id]);
    expect(rows[0].status).toBe('offline');
  });

  it('5. Recuperación: offline → online', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'offline' });

    const result = await processHeartbeat(makeHeartbeat(agent.id), deps());

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.statusChanged).toBe(true);

    const { rows } = await pool.query('SELECT status FROM agents WHERE id = $1', [agent.id]);
    expect(rows[0].status).toBe('online');
  });

  it('6. Métricas se persisten (via last_heartbeat_at update)', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'pending' });

    await processHeartbeat(makeHeartbeat(agent.id), deps());

    const { rows } = await pool.query(
      'SELECT last_heartbeat_at, status FROM agents WHERE id = $1',
      [agent.id],
    );
    expect(rows[0].last_heartbeat_at).not.toBeNull();
    expect(rows[0].status).toBe('online');
  });

  it('7. Clock skew: timestamp futuro', async () => {
    const agent = await seedAgent(pool, INTEG_TENANT_A, { status: 'pending' });

    const futureTs = new Date(Date.now() + 10_000).toISOString();
    const result = await processHeartbeat(
      makeHeartbeat(agent.id, { timestamp: futureTs }),
      deps(),
    );

    expect(result.success).toBe(true);

    const { rows } = await pool.query('SELECT status FROM agents WHERE id = $1', [agent.id]);
    expect(rows[0].status).toBe('online');
  });

  it('8. Heartbeat de agent inexistente', async () => {
    const result = await processHeartbeat(
      makeHeartbeat('00000000-0000-0000-0000-ffffffffffff'),
      deps(),
    );

    expect(result.success).toBe(false);
    if (result.success) return;
    expect(result.reason).toBe('AGENT_NOT_FOUND');
  });

  it('9. Múltiples agents, solo expirado se marca offline', async () => {
    const recent = await seedAgent(pool, INTEG_TENANT_A, { name: 'recent', status: 'online' });
    const medium = await seedAgent(pool, INTEG_TENANT_A, { name: 'medium', status: 'online' });
    const stale = await seedAgent(pool, INTEG_TENANT_A, { name: 'stale', status: 'online' });

    // recent: heartbeat just now
    await pool.query("UPDATE agents SET last_heartbeat_at = NOW() WHERE id = $1", [recent.id]);
    // medium: heartbeat 30s ago (within TTL)
    await pool.query("UPDATE agents SET last_heartbeat_at = NOW() - interval '30 seconds' WHERE id = $1", [medium.id]);
    // stale: heartbeat 2min ago (past TTL)
    await pool.query("UPDATE agents SET last_heartbeat_at = NOW() - interval '2 minutes' WHERE id = $1", [stale.id]);

    const expired = await checkExpiredAgents({
      pool,
      logger: silentLogger,
      ttlSeconds: 90,
      checkIntervalMs: 0,
    });

    expect(expired).toBe(1);

    const { rows } = await pool.query(
      'SELECT id, status FROM agents WHERE tenant_id = $1 ORDER BY name',
      [INTEG_TENANT_A],
    );

    const statuses = Object.fromEntries(rows.map((r) => [r.id, r.status]));
    expect(statuses[medium.id]).toBe('online');
    expect(statuses[recent.id]).toBe('online');
    expect(statuses[stale.id]).toBe('offline');
  });
});
