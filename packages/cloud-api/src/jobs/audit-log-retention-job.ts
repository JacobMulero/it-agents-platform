import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import { normalizeRetentionDaysForSettings } from '../services/audit-log-service.js';

export interface AuditLogRetentionDeps {
  pool: pg.Pool;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export async function runAuditLogRetention(deps: AuditLogRetentionDeps): Promise<{ deleted: number }>{
  const { pool } = deps;
  let deletedTotal = 0;

  const { rows: tenants } = await pool.query<{ id: string; settings: Record<string, unknown> | null }>(
    'SELECT id, settings FROM tenants',
  );

  for (const tenant of tenants) {
    const retentionDays = normalizeRetentionDaysForSettings(tenant.settings?.['audit_log_retention_days']);
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

    try {
      const deleted = await withTenantContext(pool, tenant.id, async (client) => {
        await client.query("SET LOCAL app.audit_cleanup = 'true'");
        const result = await client.query(
          'DELETE FROM audit_log WHERE timestamp < $1',
          [cutoff.toISOString()],
        );
        return result.rowCount ?? 0;
      });
      deletedTotal += deleted;
    } catch (err) {
      deps.logger.error({ err, tenantId: tenant.id }, 'Audit log retention cleanup failed');
    }
  }

  deps.logger.info({ deleted: deletedTotal }, 'Audit log retention cleanup completed');
  return { deleted: deletedTotal };
}
