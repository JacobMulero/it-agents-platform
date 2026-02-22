import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';
import { normalizeAIDecisionRetentionDaysForSettings } from '../services/ai-decisions/ai-decision-service.js';

export interface AIDecisionRetentionDeps {
  pool: pg.Pool;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export async function runAIDecisionRetention(deps: AIDecisionRetentionDeps): Promise<{ deleted: number }> {
  const { pool } = deps;
  let deletedTotal = 0;

  const { rows: tenants } = await pool.query<{ id: string; settings: Record<string, unknown> | null }>(
    'SELECT id, settings FROM tenants',
  );

  for (const tenant of tenants) {
    const retentionDays = normalizeAIDecisionRetentionDaysForSettings(tenant.settings?.['ai_decision_retention_days']);
    const cutoff = new Date(Date.now() - retentionDays * 24 * 60 * 60 * 1000);

    try {
      const deleted = await withTenantContext(pool, tenant.id, async (client) => {
        const result = await client.query(
          'DELETE FROM ai_decision_log WHERE timestamp < $1',
          [cutoff.toISOString()],
        );
        return result.rowCount ?? 0;
      });
      deletedTotal += deleted;
    } catch (err) {
      deps.logger.error({ err, tenantId: tenant.id }, 'AI decision retention cleanup failed');
    }
  }

  deps.logger.info({ deleted: deletedTotal }, 'AI decision retention cleanup completed');
  return { deleted: deletedTotal };
}
