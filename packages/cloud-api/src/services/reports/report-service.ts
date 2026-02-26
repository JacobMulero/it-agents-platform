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

function getBaseUrl(): string {
  if (process.env.CLOUD_API_PUBLIC_URL) return process.env.CLOUD_API_PUBLIC_URL;
  const port = process.env.CLOUD_API_PORT ?? '3001';
  return `http://localhost:${port}`;
}

async function querySectionData(
  pool: pg.Pool,
  tenantId: string,
  section: ReportSection,
  period: { from: Date; to: Date },
): Promise<string> {
  try {
    return await withTenantContext(pool, tenantId, async (client) => {
      const from = period.from.toISOString();
      const to = period.to.toISOString();

      switch (section) {
        case 'health_summary': {
          const agents = await client.query<{ status: string; count: number }>(
            `SELECT status, COUNT(*)::int AS count FROM agents WHERE tenant_id = $1 GROUP BY status`,
            [tenantId],
          );
          const rows = agents.rows
            .map((r) => `<tr><td>${r.status}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Estado</th><th>Cantidad</th></tr>${rows}</table>`;
        }
        case 'top_alerts': {
          const alerts = await client.query<{ metric_name: string; severity: string; count: number }>(
            `SELECT metric_name, severity, COUNT(*)::int AS count FROM alerts
             WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3
             GROUP BY metric_name, severity ORDER BY count DESC LIMIT 10`,
            [tenantId, from, to],
          );
          if (alerts.rows.length === 0) return '<p style="color:#6b7280;">Sin alertas en el periodo.</p>';
          const rows = alerts.rows
            .map((r) => `<tr><td>${r.metric_name}</td><td>${r.severity}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Métrica</th><th>Severidad</th><th>Total</th></tr>${rows}</table>`;
        }
        case 'mttr_trends': {
          const mttr = await client.query<{ avg_minutes: number }>(
            `SELECT COALESCE(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at))/60), 0)::numeric(10,1) AS avg_minutes
             FROM alerts WHERE tenant_id = $1 AND resolved_at IS NOT NULL AND created_at >= $2 AND created_at <= $3`,
            [tenantId, from, to],
          );
          const avg = mttr.rows[0]?.avg_minutes ?? 0;
          return `<p>MTTR promedio: <strong>${avg} minutos</strong></p>`;
        }
        case 'ai_actions': {
          const ai = await client.query<{ decision_type: string; count: number }>(
            `SELECT decision_type, COUNT(*)::int AS count FROM ai_decision_log
             WHERE tenant_id = $1 AND timestamp >= $2 AND timestamp <= $3
             GROUP BY decision_type ORDER BY count DESC`,
            [tenantId, from, to],
          );
          if (ai.rows.length === 0) return '<p style="color:#6b7280;">Sin acciones IA en el periodo.</p>';
          const rows = ai.rows
            .map((r) => `<tr><td>${r.decision_type}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Tipo</th><th>Total</th></tr>${rows}</table>`;
        }
        case 'inventory_changes': {
          const changes = await client.query<{ change_type: string; count: number }>(
            `SELECT change_type, COUNT(*)::int AS count FROM inventory_changes
             WHERE tenant_id = $1 AND detected_at >= $2 AND detected_at <= $3
             GROUP BY change_type`,
            [tenantId, from, to],
          );
          if (changes.rows.length === 0) return '<p style="color:#6b7280;">Sin cambios de inventario en el periodo.</p>';
          const rows = changes.rows
            .map((r) => `<tr><td>${r.change_type}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Tipo cambio</th><th>Total</th></tr>${rows}</table>`;
        }
        case 'vulnerabilities': {
          const vulns = await client.query<{ severity: string; count: number }>(
            `SELECT severity, COUNT(*)::int AS count FROM vulnerabilities
             WHERE tenant_id = $1 AND status != 'resolved'
             GROUP BY severity ORDER BY count DESC`,
            [tenantId],
          );
          if (vulns.rows.length === 0) return '<p style="color:#6b7280;">Sin vulnerabilidades activas.</p>';
          const rows = vulns.rows
            .map((r) => `<tr><td>${r.severity}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Severidad</th><th>Total</th></tr>${rows}</table>`;
        }
        case 'approval_summary': {
          const approvals = await client.query<{ status: string; count: number }>(
            `SELECT status, COUNT(*)::int AS count FROM approval_requests
             WHERE tenant_id = $1 AND created_at >= $2 AND created_at <= $3
             GROUP BY status`,
            [tenantId, from, to],
          );
          if (approvals.rows.length === 0) return '<p style="color:#6b7280;">Sin solicitudes de aprobación en el periodo.</p>';
          const rows = approvals.rows
            .map((r) => `<tr><td>${r.status}</td><td>${r.count}</td></tr>`)
            .join('');
          return `<table style="width:100%;border-collapse:collapse;"><tr><th style="text-align:left;">Estado</th><th>Total</th></tr>${rows}</table>`;
        }
        default:
          return '<p style="color:#6b7280;">Sección no disponible.</p>';
      }
    });
  } catch {
    return '<p style="color:#6b7280;">Datos no disponibles para esta sección.</p>';
  }
}

async function buildSectionHtml(
  pool: pg.Pool,
  tenantId: string,
  section: ReportSection,
  period: { from: Date; to: Date },
): Promise<string> {
  const titleBySection: Record<ReportSection, string> = {
    health_summary: 'Resumen de salud',
    top_alerts: 'Top alertas',
    mttr_trends: 'Tendencia MTTR',
    ai_actions: 'Acciones IA',
    inventory_changes: 'Cambios en inventario',
    vulnerabilities: 'Vulnerabilidades',
    approval_summary: 'Resumen de aprobaciones',
  };

  const data = await querySectionData(pool, tenantId, section, period);

  return `
    <section style="margin-bottom:24px;">
      <h3 style="margin:0 0 8px 0;">${titleBySection[section]}</h3>
      ${data}
    </section>
  `;
}

function buildReportHtml(input: { tenantName: string; sectionsHtml: string; periodLabel: string }): string {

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
    ${input.sectionsHtml}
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

async function generatePdfFromHtml(html: string): Promise<string> {
  const PDFDocument = (await import('pdfkit')).default;

  return new Promise<string>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => {
      const pdfBuffer = Buffer.concat(chunks);
      resolve(pdfBuffer.toString('base64'));
    });
    doc.on('error', reject);

    // Strip HTML tags and render as plain text in the PDF
    const textContent = html
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/?(p|div|section|h[1-6]|tr|li)[^>]*>/gi, '\n')
      .replace(/<\/?(td|th)[^>]*>/gi, '\t')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    doc.fontSize(10).text(textContent, { align: 'left' });
    doc.end();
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

    const sectionHtmlParts = await Promise.all(
      input.sections.map((section) =>
        buildSectionHtml(deps.pool, input.tenantId, section, period),
      ),
    );
    const sectionsHtml = sectionHtmlParts.join('\n');

    const html = buildReportHtml({
      tenantName,
      sectionsHtml,
      periodLabel: period.label,
    });
    const pdfBase64 = await generatePdfFromHtml(html);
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

