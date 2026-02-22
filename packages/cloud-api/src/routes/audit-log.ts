import { Router, type Request, type Response } from 'express';
import type { AuditLogFilters } from '@it-agents/shared';

export interface AuditLogRouterDeps {
  listAuditLogs: (tenantId: string, filters: AuditLogFilters) => Promise<{ rows: unknown[]; total: number; limit: number; offset: number }>;
  exportAuditLogs: (tenantId: string, filters: AuditLogFilters) => Promise<unknown[]>;
  buildComplianceReport: (tenantId: string, period: 'monthly') => Promise<{ report: string; period: string; range: { from: string; to: string }; summary: unknown }>;
}

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return undefined;
  return parsed;
}

function buildFilters(req: Request): AuditLogFilters {
  return {
    actor_id: req.query.actor as string | undefined,
    action: req.query.action as AuditLogFilters['action'],
    resource_type: req.query.resource_type as string | undefined,
    from: req.query.from as string | undefined,
    to: req.query.to as string | undefined,
    limit: parseNumber(req.query.limit as string | undefined),
    offset: parseNumber(req.query.offset as string | undefined),
  };
}

export function createAuditLogRouter(deps: AuditLogRouterDeps): Router {
  const router = Router();

  // GET /audit-log
  router.get('/audit-log', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const filters = buildFilters(req);

    try {
      const result = await deps.listAuditLogs(tenantId, filters);
      res.json({ data: result.rows, meta: { total: result.total, limit: result.limit, offset: result.offset } });
    } catch (error) {
      console.error('[audit-log] Error listing audit logs:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list audit log' } });
    }
  });

  // GET /audit-log/export?format=csv|json
  router.get('/audit-log/export', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const format = (req.query.format as string | undefined) ?? 'csv';
    if (!['csv', 'json'].includes(format)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'format must be csv or json' } });
      return;
    }

    const filters = buildFilters(req);

    try {
      const rows = await deps.exportAuditLogs(tenantId, filters);

      if (format === 'json') {
        res.json(rows);
        return;
      }

      const headers = [
        'id',
        'tenant_id',
        'timestamp',
        'actor_type',
        'actor_id',
        'action',
        'resource_type',
        'resource_id',
        'details',
        'ip_address',
        'user_agent',
      ];

      const lines = [headers.join(',')];
      for (const row of rows as Record<string, unknown>[]) {
        const values = headers.map((key) => {
          const value = row[key];
          const stringValue = value === null || value === undefined
            ? ''
            : typeof value === 'object'
              ? JSON.stringify(value)
              : String(value);
          if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
            return `"${stringValue.replace(/"/g, '""')}"`;
          }
          return stringValue;
        });
        lines.push(values.join(','));
      }

      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename=audit-log.csv');
      res.status(200).send(lines.join('\n'));
    } catch (error) {
      console.error('[audit-log] Error exporting audit log:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to export audit log' } });
    }
  });

  // GET /compliance/report?period=monthly
  router.get('/compliance/report', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const period = (req.query.period as string | undefined) ?? 'monthly';
    if (period !== 'monthly') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'period must be monthly' } });
      return;
    }

    try {
      const report = await deps.buildComplianceReport(tenantId, 'monthly');
      res.json({ data: report });
    } catch (error) {
      console.error('[audit-log] Error building compliance report:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to build compliance report' } });
    }
  });

  return router;
}
