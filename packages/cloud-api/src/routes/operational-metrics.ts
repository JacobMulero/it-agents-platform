import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { OperationalGroupBy, OperationalMetricsSummary } from '@it-agents/shared';
import { isValidOperationalPeriod } from '../services/metrics/operational-metrics-service.js';

const GROUP_BY_VALUES: OperationalGroupBy[] = ['agent', 'alert_type', 'runbook'];

function isValidGroupBy(value: string): value is OperationalGroupBy {
  return GROUP_BY_VALUES.includes(value as OperationalGroupBy);
}

export interface OperationalMetricsRouterDeps {
  getOperationalMetrics: (tenantId: string, period: '7d' | '30d' | '90d', groupBy: OperationalGroupBy, group?: string) => Promise<OperationalMetricsSummary>;
  exportOperationalMetricsCsv: (tenantId: string, period: '7d' | '30d' | '90d') => Promise<string>;
}

export function createOperationalMetricsRouter(deps: OperationalMetricsRouterDeps): RouterType {
  const router: RouterType = Router();

  // GET /metrics/operational
  router.get('/metrics/operational', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const period = req.query.period as string | undefined;
    const groupBy = req.query.group_by as string | undefined;
    const group = req.query.group as string | undefined;

    if (!period || !isValidOperationalPeriod(period)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'period must be one of 7d, 30d, 90d' } });
      return;
    }

    if (!groupBy || !isValidGroupBy(groupBy)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'group_by must be one of agent, alert_type, runbook' } });
      return;
    }

    try {
      const data = await deps.getOperationalMetrics(tenantId, period, groupBy, group);
      res.json({ data });
    } catch (error) {
      console.error('[operational-metrics] Error computing metrics:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to compute operational metrics' } });
    }
  });

  // GET /metrics/operational/export?format=csv
  router.get('/metrics/operational/export', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const format = (req.query.format as string | undefined) ?? 'csv';
    const period = (req.query.period as string | undefined) ?? '7d';

    if (format !== 'csv') {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'format must be csv' } });
      return;
    }

    if (!isValidOperationalPeriod(period)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'period must be one of 7d, 30d, 90d' } });
      return;
    }

    try {
      const csv = await deps.exportOperationalMetricsCsv(tenantId, period);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename=operational-metrics-${period}.csv`);
      res.status(200).send(csv);
    } catch (error) {
      console.error('[operational-metrics] Error exporting CSV:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to export operational metrics' } });
    }
  });

  return router;
}
