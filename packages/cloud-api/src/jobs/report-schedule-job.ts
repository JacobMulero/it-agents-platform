import type pg from 'pg';
import type { ReportSchedule } from '@it-agents/shared';
import { listReportSchedules, updateReportScheduleLastGenerated } from '../repositories/report-repository.js';
import { createReportService } from '../services/reports/report-service.js';

export interface ReportScheduleJobDeps {
  pool: pg.Pool;
  logger: { info: Function; warn?: Function; error: Function };
  now?: () => Date;
}

function startOfWeekUTC(date: Date): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const day = d.getUTCDay();
  const diff = (day + 6) % 7; // Monday=0
  d.setUTCDate(d.getUTCDate() - diff);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function startOfMonthUTC(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1, 0, 0, 0, 0));
}

function shouldRunSchedule(schedule: ReportSchedule, now: Date): boolean {
  if (!schedule.active) return false;

  if (schedule.frequency === 'weekly') {
    if (schedule.day_of_week == null) return false;
    if (now.getUTCDay() !== schedule.day_of_week) return false;
    const last = schedule.last_generated_at ? new Date(schedule.last_generated_at) : null;
    const weekStart = startOfWeekUTC(now);
    return !last || last < weekStart;
  }

  if (schedule.frequency === 'monthly') {
    if (schedule.day_of_month == null) return false;
    if (now.getUTCDate() !== schedule.day_of_month) return false;
    const last = schedule.last_generated_at ? new Date(schedule.last_generated_at) : null;
    const monthStart = startOfMonthUTC(now);
    return !last || last < monthStart;
  }

  return false;
}

export async function runReportScheduleJob(deps: ReportScheduleJobDeps): Promise<{ generated: number }>{
  const now = deps.now ? deps.now() : new Date();
  const reportService = createReportService({ pool: deps.pool, logger: deps.logger, now: deps.now });

  const { rows: tenants } = await deps.pool.query<{ id: string }>('SELECT id FROM tenants');
  let generated = 0;

  for (const tenant of tenants) {
    try {
      const schedules = await listReportSchedules(deps.pool, tenant.id, { activeOnly: true });
      for (const schedule of schedules) {
        if (!shouldRunSchedule(schedule, now)) continue;

        await reportService.generateReport({
          tenantId: tenant.id,
          scheduleId: schedule.id,
          frequency: schedule.frequency,
          recipients: schedule.recipients,
          sections: schedule.sections,
        });

        await updateReportScheduleLastGenerated(deps.pool, tenant.id, schedule.id, now.toISOString());
        generated += 1;
      }
    } catch (err) {
      deps.logger.error({ err, tenantId: tenant.id }, 'Report schedule job failed for tenant');
    }
  }

  deps.logger.info({ generated }, 'Report schedule job completed');
  return { generated };
}

