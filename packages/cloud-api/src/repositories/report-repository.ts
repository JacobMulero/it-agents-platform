import type pg from 'pg';
import type {
  ReportSchedule,
  ReportScheduleInput,
  ReportHistoryEntry,
  ReportHistoryFilters,
} from '@it-agents/shared';
import { withTenantContext } from '../db/tenant-context.js';

function clampLimit(limit?: number): number {
  if (!limit || Number.isNaN(limit)) return 50;
  return Math.min(Math.max(limit, 1), 200);
}

function clampOffset(offset?: number): number {
  if (!offset || Number.isNaN(offset)) return 0;
  return Math.max(offset, 0);
}

export async function createReportSchedule(
  pool: pg.Pool,
  tenantId: string,
  input: ReportScheduleInput,
): Promise<ReportSchedule> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ReportSchedule>(
      `INSERT INTO report_schedules
        (tenant_id, frequency, recipients, sections, day_of_week, day_of_month, active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, tenant_id, frequency, recipients,
                 sections::text[] AS sections,
                 day_of_week, day_of_month, active, last_generated_at, created_at, updated_at`,
      [
        tenantId,
        input.frequency,
        input.recipients,
        input.sections,
        input.day_of_week ?? null,
        input.day_of_month ?? null,
        input.active ?? true,
      ],
    );
    return rows[0];
  });
}

export async function listReportSchedules(
  pool: pg.Pool,
  tenantId: string,
  opts: { activeOnly?: boolean } = {},
): Promise<ReportSchedule[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const conditions = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    if (opts.activeOnly) {
      conditions.push('active = true');
    }
    const where = conditions.join(' AND ');
    const { rows } = await client.query<ReportSchedule>(
      `SELECT id, tenant_id, frequency, recipients,
              sections::text[] AS sections,
              day_of_week, day_of_month, active, last_generated_at, created_at, updated_at
       FROM report_schedules WHERE ${where} ORDER BY created_at DESC`,
      params,
    );
    return rows;
  });
}

export async function updateReportScheduleLastGenerated(
  pool: pg.Pool,
  tenantId: string,
  scheduleId: string,
  timestamp: string,
): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query(
      `UPDATE report_schedules
       SET last_generated_at = $1, updated_at = NOW()
       WHERE tenant_id = $2 AND id = $3`,
      [timestamp, tenantId, scheduleId],
    );
  });
}

export async function insertReportHistory(
  pool: pg.Pool,
  tenantId: string,
  input: {
    schedule_id?: string | null;
    frequency?: ReportHistoryEntry['frequency'];
    recipients: string[];
    sections: ReportHistoryEntry['sections'];
    period_start: string;
    period_end: string;
    generated_at: string;
    html_content: string;
    pdf_base64: string;
    pdf_url: string;
    expires_at: string;
  },
): Promise<ReportHistoryEntry> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ReportHistoryEntry>(
      `INSERT INTO report_history
        (tenant_id, schedule_id, frequency, recipients, sections, period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       RETURNING id, tenant_id, schedule_id, frequency, recipients,
                 sections::text[] AS sections,
                 period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at`,
      [
        tenantId,
        input.schedule_id ?? null,
        input.frequency ?? null,
        input.recipients,
        input.sections,
        input.period_start,
        input.period_end,
        input.generated_at,
        input.html_content,
        input.pdf_base64,
        input.pdf_url,
        input.expires_at,
      ],
    );
    return rows[0];
  });
}

export async function listReportHistory(
  pool: pg.Pool,
  tenantId: string,
  filters: ReportHistoryFilters = {},
): Promise<{ rows: ReportHistoryEntry[]; total: number; limit: number; offset: number }> {
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = clampLimit(filters.limit);
    const offset = clampOffset(filters.offset);

    const countResult = await client.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM report_history WHERE tenant_id = $1',
      [tenantId],
    );

    const dataResult = await client.query<ReportHistoryEntry>(
      `SELECT id, tenant_id, schedule_id, frequency, recipients,
              sections::text[] AS sections,
              period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at
       FROM report_history
       WHERE tenant_id = $1
       ORDER BY generated_at DESC
       LIMIT $2 OFFSET $3`,
      [tenantId, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0, limit, offset };
  });
}

export async function getReportHistoryById(
  pool: pg.Pool,
  tenantId: string,
  reportId: string,
): Promise<ReportHistoryEntry | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<ReportHistoryEntry>(
      `SELECT id, tenant_id, schedule_id, frequency, recipients,
              sections::text[] AS sections,
              period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at
       FROM report_history WHERE tenant_id = $1 AND id = $2`,
      [tenantId, reportId],
    );
    return rows[0] ?? null;
  });
}

export async function deleteExpiredReports(
  pool: pg.Pool,
  tenantId: string,
  now: string,
): Promise<number> {
  return withTenantContext(pool, tenantId, async (client) => {
    const result = await client.query(
      'DELETE FROM report_history WHERE tenant_id = $1 AND expires_at < $2',
      [tenantId, now],
    );
    return result.rowCount ?? 0;
  });
}

