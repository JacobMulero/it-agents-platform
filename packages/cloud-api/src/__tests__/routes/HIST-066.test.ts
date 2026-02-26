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
import type { ReportSection } from '@it-agents/shared';
import { runReportScheduleJob } from '../../jobs/report-schedule-job.js';
import { runReportRetentionJob } from '../../jobs/report-retention-job.js';
import { withTenantContext } from '../../db/tenant-context.js';

const ALL_SECTIONS: ReportSection[] = [
  'health_summary',
  'top_alerts',
  'mttr_trends',
  'ai_actions',
  'inventory_changes',
  'vulnerabilities',
  'approval_summary',
];

async function cleanupReports(pool: pg.Pool, tenantId: string): Promise<void> {
  await withTenantContext(pool, tenantId, async (client) => {
    await client.query('DELETE FROM report_history WHERE tenant_id = $1', [tenantId]);
    await client.query('DELETE FROM report_schedules WHERE tenant_id = $1', [tenantId]);
  });
}

describeIfDb('HIST-066: informes periodicos automatizados', () => {
  let pool: pg.Pool;
  let app: ReturnType<typeof createApp>;
  let publishToServiceBus: ReturnType<typeof createMockPublish>;

  beforeAll(async () => {
    pool = await setupIntegrationDb();
    await seedTenant(pool, INTEG_TENANT_A, { name: 'Reports Tenant A' });
    await seedTenant(pool, INTEG_TENANT_B, { name: 'Reports Tenant B' });
  });

  beforeEach(async () => {
    publishToServiceBus = createMockPublish();
    app = createApp(pool, { publishToServiceBus, logger: silentLogger });
    await cleanupReports(pool, INTEG_TENANT_A);
    await cleanupReports(pool, INTEG_TENANT_B);
  });

  afterAll(async () => {
    await cleanupTenant(pool, INTEG_TENANT_A);
    await cleanupTenant(pool, INTEG_TENANT_B);
    await pool.end();
  });

  it('Configuracion de informe: POST /reports/schedule con frecuencia, destinatarios y secciones', async () => {
    const res = await request(app)
      .post('/reports/schedule')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        frequency: 'weekly',
        recipients: ['ops@tenant-a.test'],
        sections: ['health_summary', 'top_alerts'],
        day_of_week: 1,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.frequency).toBe('weekly');
    expect(res.body.data.recipients).toEqual(['ops@tenant-a.test']);
    expect(res.body.data.sections).toEqual(['health_summary', 'top_alerts']);
    expect(res.body.data.day_of_week).toBe(1);
    expect(res.body.data.day_of_month).toBeNull();
  });

  it('Secciones disponibles: rechaza secciones no soportadas', async () => {
    const res = await request(app)
      .post('/reports/schedule')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        frequency: 'monthly',
        recipients: ['ops@tenant-a.test'],
        sections: ['health_summary', 'unknown_section'],
        day_of_month: 1,
      });

    expect(res.status).toBe(400);
  });

  it('Generacion automatica segun schedule configurado (cron job)', async () => {
    await request(app)
      .post('/reports/schedule')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        frequency: 'weekly',
        recipients: ['ops@tenant-a.test'],
        sections: ['health_summary'],
        day_of_week: 1,
      });

    await runReportScheduleJob({
      pool,
      logger: silentLogger,
      now: () => new Date('2026-02-23T08:00:00Z'),
    });

    const history = await request(app)
      .get('/reports/history')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(history.status).toBe(200);
    expect(history.body.data).toHaveLength(1);
    expect(history.body.data[0].frequency).toBe('weekly');
  });

  it('Email HTML con datos reales en tablas', async () => {
    const res = await request(app)
      .post('/reports/generate')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        sections: ['health_summary', 'mttr_trends'],
      });

    expect(res.status).toBe(201);

    const { rows } = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      return client.query<{ html_content: string }>(
        'SELECT html_content FROM report_history WHERE id = $1',
        [res.body.data.id],
      );
    });

    expect(rows[0].html_content).toContain('Resumen de salud');
    expect(rows[0].html_content).toContain('Tendencia MTTR');
  });

  it('Adjunto PDF con el mismo contenido para archivo', async () => {
    const res = await request(app)
      .post('/reports/generate')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        sections: ['health_summary'],
      });

    expect(res.status).toBe(201);

    const { rows } = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      return client.query<{ pdf_base64: string }>(
        'SELECT pdf_base64 FROM report_history WHERE id = $1',
        [res.body.data.id],
      );
    });

    expect(rows[0].pdf_base64).toBeTruthy();
  });

  it('API: POST /reports/generate retorna URL del PDF', async () => {
    const res = await request(app)
      .post('/reports/generate')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        sections: ALL_SECTIONS,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.pdf_url).toContain('/reports/history/');
  });

  it('GET /reports/history devuelve historial con link de descarga', async () => {
    await request(app)
      .post('/reports/generate')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        sections: ['health_summary'],
      });

    const history = await request(app)
      .get('/reports/history')
      .set('X-Tenant-Id', INTEG_TENANT_A);

    expect(history.status).toBe(200);
    expect(history.body.data.length).toBeGreaterThan(0);
    expect(history.body.data[0].pdf_url).toContain('/reports/history/');
  });

  it('Cada informe generado se almacena 90 dias (retencion)', async () => {
    const oldDate = new Date('2025-10-01T00:00:00Z');
    const recentDate = new Date('2026-02-01T00:00:00Z');

    await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      await client.query(
        `INSERT INTO report_history
          (tenant_id, schedule_id, frequency, recipients, sections, period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at)
         VALUES ($1, NULL, 'weekly', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          INTEG_TENANT_A,
          ['ops@tenant-a.test'],
          ['health_summary'],
          new Date(oldDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          oldDate.toISOString(),
          oldDate.toISOString(),
          '<html>old</html>',
          Buffer.from('old-pdf').toString('base64'),
          'https://reports.test/old.pdf',
          new Date(oldDate.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        ],
      );

      await client.query(
        `INSERT INTO report_history
          (tenant_id, schedule_id, frequency, recipients, sections, period_start, period_end, generated_at, html_content, pdf_base64, pdf_url, expires_at)
         VALUES ($1, NULL, 'weekly', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          INTEG_TENANT_A,
          ['ops@tenant-a.test'],
          ['health_summary'],
          new Date(recentDate.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString(),
          recentDate.toISOString(),
          recentDate.toISOString(),
          '<html>recent</html>',
          Buffer.from('recent-pdf').toString('base64'),
          'https://reports.test/recent.pdf',
          new Date(recentDate.getTime() + 90 * 24 * 60 * 60 * 1000).toISOString(),
        ],
      );
    });

    await runReportRetentionJob({
      pool,
      logger: silentLogger,
      now: () => new Date('2026-02-22T00:00:00Z'),
    });

    const { rows } = await withTenantContext(pool, INTEG_TENANT_A, async (client) => {
      return client.query<{ count: number }>(
        'SELECT COUNT(*)::int AS count FROM report_history WHERE tenant_id = $1',
        [INTEG_TENANT_A],
      );
    });

    expect(rows[0].count).toBe(1);
  });

  it('RLS: cada tenant solo ve y configura sus propios informes', async () => {
    await request(app)
      .post('/reports/schedule')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        frequency: 'monthly',
        recipients: ['ops@tenant-a.test'],
        sections: ['health_summary'],
        day_of_month: 1,
      });

    await request(app)
      .post('/reports/generate')
      .set('X-Tenant-Id', INTEG_TENANT_A)
      .send({
        sections: ['health_summary'],
      });

    const otherHistory = await request(app)
      .get('/reports/history')
      .set('X-Tenant-Id', INTEG_TENANT_B);

    expect(otherHistory.status).toBe(200);
    expect(otherHistory.body.data).toHaveLength(0);
  });
});
