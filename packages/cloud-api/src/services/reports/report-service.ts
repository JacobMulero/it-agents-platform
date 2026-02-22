import type pg from 'pg';
import type {
  ReportFrequency,
  ReportSection,
  ReportHistoryEntry,
} from '@it-agents/shared';
import { insertReportHistory } from '../../repositories/report-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface ReportServiceDeps {
  pool: pg.Pool;
  logger: { info: Function; warn?: Function; error: Function };
  baseUrl?: string;
  now?: () => Date;
}

const PLACEHOLDER_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMB/6X2n7sAAAAASUVORK5CYII=';

function getBaseUrl(): string {
  if (process.env.CLOUD_API_PUBLIC_URL) return process.env.CLOUD_API_PUBLIC_URL;
  const port = process.env.CLOUD_API_PORT ?? '3001';
  return `http://localhost:${port}`;
}

function buildSectionHtml(section: ReportSection): string {
  const titleBySection: Record<ReportSection, string> = {
    health_summary: 'Resumen de salud',
    top_alerts: 'Top alertas',
    mttr_trends: 'Tendencia MTTR',
    ai_actions: 'Acciones IA',
    inventory_changes: 'Cambios en inventario',
    vulnerabilities: 'Vulnerabilidades',
    approval_summary: 'Resumen de aprobaciones',
  };

  return `
    <section style="margin-bottom:24px;">
      <h3 style="margin:0 0 8px 0;">${titleBySection[section]}</h3>
      <img src="data:image/png;base64,${PLACEHOLDER_PNG_BASE64}" alt="${section}" style="max-width:100%; height:auto;" />
      <p style="color:#4b5563; margin-top:8px;">Sección generada automáticamente.</p>
    </section>
  `;
}

function buildReportHtml(input: { tenantName: string; sections: ReportSection[]; periodLabel: string }): string {
  const sectionsHtml = input.sections.map((section) => buildSectionHtml(section)).join('\n');

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Informe ${input.tenantName}</title>
</head>
<body style="font-family: Arial, sans-serif; margin: 0; padding: 0; background: #f6f7fb;">
  <div style="max-width: 700px; margin: 0 auto; padding: 24px; background: #ffffff; border-radius: 12px;">
    <h2 style="margin-top:0; color:#1f2933;">Informe de infraestructura</h2>
    <p style="color:#6b7280;">Tenant: ${input.tenantName} • Periodo: ${input.periodLabel}</p>
    ${sectionsHtml}
  </div>
</body>
</html>`;
}

function calculatePeriod(now: Date, frequency?: ReportFrequency | null): { from: Date; to: Date; label: string } {
  const to = new Date(now);
  const from = new Date(now);
  if (frequency === 'monthly') {
    from.setDate(from.getDate() - 30);
    return { from, to, label: 'Últimos 30 días' };
  }
  if (frequency === 'weekly') {
    from.setDate(from.getDate() - 7);
    return { from, to, label: 'Últimos 7 días' };
  }
  from.setDate(from.getDate() - 7);
  return { from, to, label: 'Últimos 7 días' };
}

async function getTenantName(pool: pg.Pool, tenantId: string): Promise<string> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ name: string }>(
      'SELECT name FROM tenants WHERE id = $1',
      [tenantId],
    );
    return rows[0]?.name ?? tenantId;
  });
}

export function createReportService(deps: ReportServiceDeps) {
  const baseUrl = deps.baseUrl ?? getBaseUrl();
  const nowFn = deps.now ?? (() => new Date());

  async function generateReport(input: {
    tenantId: string;
    scheduleId?: string | null;
    frequency?: ReportFrequency | null;
    recipients: string[];
    sections: ReportSection[];
  }): Promise<ReportHistoryEntry> {
    const now = nowFn();
    const period = calculatePeriod(now, input.frequency ?? null);
    const tenantName = await getTenantName(deps.pool, input.tenantId);
    const html = buildReportHtml({
      tenantName,
      sections: input.sections,
      periodLabel: period.label,
    });
    const pdfBase64 = Buffer.from(`PDF:${html}`).toString('base64');
    const expiresAt = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const placeholderUrl = `${baseUrl}/reports/history/pending`;

    const history = await insertReportHistory(deps.pool, input.tenantId, {
      schedule_id: input.scheduleId ?? null,
      frequency: input.frequency ?? null,
      recipients: input.recipients,
      sections: input.sections,
      period_start: period.from.toISOString(),
      period_end: period.to.toISOString(),
      generated_at: now.toISOString(),
      html_content: html,
      pdf_base64: pdfBase64,
      pdf_url: placeholderUrl,
      expires_at: expiresAt.toISOString(),
    });

    const pdfUrl = `${baseUrl}/reports/history/${history.id}/download`;
    if (history.pdf_url !== pdfUrl) {
      await withTenantContext(deps.pool, input.tenantId, async (client) => {
        await client.query(
          'UPDATE report_history SET pdf_url = $1 WHERE id = $2',
          [pdfUrl, history.id],
        );
      });
      return { ...history, pdf_url: pdfUrl };
    }

    return history;
  }

  return {
    generateReport,
  };
}

