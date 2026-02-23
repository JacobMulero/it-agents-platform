import pg from 'pg';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { vi } from 'vitest';
import { runMigrations } from '../../db/migrate.js';
import type { ProcessorDeps } from '../../services/registration/registration-processor.js';
import type { CommandQueueDeps } from '../../services/command-queue-service.js';

export const TEST_DB_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

export const MIGRATIONS_DIR = path.resolve(
  import.meta.dirname,
  '../../db/migrations',
);

// Tenant IDs that don't collide with rls.test.ts
export const INTEG_TENANT_A = 'aaaaaaaa-0000-0000-0000-111111111111';
export const INTEG_TENANT_B = 'aaaaaaaa-0000-0000-0000-222222222222';

export async function setupIntegrationDb(): Promise<pg.Pool> {
  const pool = new pg.Pool({ connectionString: TEST_DB_URL });
  await runMigrations(pool, { migrationsDir: MIGRATIONS_DIR });
  return pool;
}

export async function seedTenant(
  pool: pg.Pool,
  tenantId: string,
  opts: { name: string; maxAgents?: number },
): Promise<void> {
  await pool.query(
    `INSERT INTO tenants (id, name, max_agents)
     VALUES ($1, $2, $3)
     ON CONFLICT (id) DO NOTHING`,
    [tenantId, opts.name, opts.maxAgents ?? 10],
  );

  await pool.query(
    `INSERT INTO tenant_limits (tenant_id, max_agents)
     VALUES ($1, $2)
     ON CONFLICT (tenant_id) DO NOTHING`,
    [tenantId, opts.maxAgents ?? 10],
  );
}

export interface SeedAgentOpts {
  name?: string;
  hostname?: string;
  fingerprint?: string;
  status?: string;
}

export interface SeedAgentRow {
  id: string;
  tenant_id: string;
  name: string;
  hostname: string;
  fingerprint: string;
  status: string;
}

export async function seedAgent(
  pool: pg.Pool,
  tenantId: string,
  opts: SeedAgentOpts = {},
): Promise<SeedAgentRow> {
  const name = opts.name ?? `agent-${randomUUID().slice(0, 8)}`;
  const hostname = opts.hostname ?? `${name}.test.local`;
  const fingerprint = opts.fingerprint ?? `sha256:${randomUUID().replace(/-/g, '')}`;
  const status = opts.status ?? 'pending';

  const { rows } = await pool.query<SeedAgentRow>(
    `INSERT INTO agents (tenant_id, name, hostname, fingerprint, status)
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, tenant_id, name, hostname, fingerprint, status`,
    [tenantId, name, hostname, fingerprint, status],
  );
  return rows[0];
}

export async function cleanupTenant(
  pool: pg.Pool,
  tenantId: string,
): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('DELETE FROM webhook_deliveries WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM webhooks WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM self_healing_logs WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM self_healing_metrics WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM notification_unsubscribe_tokens WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM notifications_log WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM user_push_subscriptions WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM user_notification_preferences WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM tenant_email_configs WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM tenant_chat_integrations WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM rate_limit_alerts WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM rate_limit_events WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM tenant_storage_usage WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM tenant_limits WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM report_history WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM report_schedules WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM approval_audit_logs WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM audit_log WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM approval_requests WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM runbook_executions WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM runbooks WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM agent_groups WHERE tenant_id = $1', [tenantId]);
      await client.query('DELETE FROM groups WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM incidents WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alerts WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM alert_rules WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM task_executions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM scheduled_tasks WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM prompt_templates WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostic_actions WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM diagnostics WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM commands WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agent_configurations WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM agents WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM registration_tokens WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM users WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM tenants WHERE id = $1', [tenantId]);
  } finally {
    client.release();
  }
}

export const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
};

export function createMockSendResponse(): ProcessorDeps['sendResponse'] {
  return vi.fn(async () => {});
}

export function createMockPublish(): CommandQueueDeps['publishToServiceBus'] {
  return vi.fn(async () => {});
}
