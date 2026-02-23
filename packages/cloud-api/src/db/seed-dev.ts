/**
 * Dev seed: creates a default tenant and multi-use registration token
 * for local Docker Compose development.
 *
 * Idempotent: uses ON CONFLICT DO NOTHING so it's safe to run on every startup.
 * Only runs when NODE_ENV=development (called from main.ts).
 */
import type pg from 'pg';
import { hashToken } from '../services/registration/token-generator.js';

// Use AZURE_TENANT_ID if available (matches JWT tid claim from Azure Entra ID)
const DEV_TENANT_ID = process.env.AZURE_TENANT_ID || '00000000-0000-0000-0000-000000000001';
const DEV_TENANT_NAME = 'dev-tenant';
const DEV_REGISTRATION_TOKEN = 'dev-registration-token-2026';
const DEV_TOKEN_ID = '00000000-0000-0000-0000-000000000002';

interface Logger {
  info: (...args: unknown[]) => void;
}

export async function seedDevData(pool: pg.Pool, logger: Logger): Promise<void> {
  const tokenHash = hashToken(DEV_REGISTRATION_TOKEN);

  // Tenant (no RLS on tenants table)
  const tenantResult = await pool.query(
    `INSERT INTO tenants (id, name, max_agents)
     VALUES ($1, $2, 100)
     ON CONFLICT (id) DO NOTHING`,
    [DEV_TENANT_ID, DEV_TENANT_NAME],
  );

  if (tenantResult.rowCount && tenantResult.rowCount > 0) {
    logger.info(`Seed: created dev tenant "${DEV_TENANT_NAME}" (${DEV_TENANT_ID})`);
  }

  await pool.query(
    `INSERT INTO tenant_limits (tenant_id, max_agents)
     VALUES ($1, 100)
     ON CONFLICT (tenant_id) DO NOTHING`,
    [DEV_TENANT_ID],
  );

  // Registration token (RLS enabled, but pool connects as superuser which bypasses RLS)
  const tokenResult = await pool.query(
    `INSERT INTO registration_tokens (id, tenant_id, token_hash, type, max_uses, expires_at, label)
     VALUES ($1, $2, $3, 'multi-use', 100, NOW() + INTERVAL '1 year', 'dev-auto-seed')
     ON CONFLICT (id) DO NOTHING`,
    [DEV_TOKEN_ID, DEV_TENANT_ID, tokenHash],
  );

  if (tokenResult.rowCount && tokenResult.rowCount > 0) {
    logger.info(`Seed: created dev registration token (use REGISTRATION_TOKEN=${DEV_REGISTRATION_TOKEN})`);
  }
}
