import type pg from 'pg';
import { deleteExpiredReports } from '../repositories/report-repository.js';

export interface ReportRetentionJobDeps {
  pool: pg.Pool;
  logger: { info: Function; warn?: Function; error: Function };
  now?: () => Date;
}

export async function runReportRetentionJob(deps: ReportRetentionJobDeps): Promise<{ deleted: number }>{
  const now = deps.now ? deps.now() : new Date();
  const { rows: tenants } = await deps.pool.query<{ id: string }>('SELECT id FROM tenants');

  let deletedTotal = 0;

  for (const tenant of tenants) {
    try {
      const deleted = await deleteExpiredReports(deps.pool, tenant.id, now.toISOString());
      deletedTotal += deleted;
    } catch (err) {
      deps.logger.error({ err, tenantId: tenant.id }, 'Report retention cleanup failed');
    }
  }

  deps.logger.info({ deleted: deletedTotal }, 'Report retention cleanup completed');
  return { deleted: deletedTotal };
}

