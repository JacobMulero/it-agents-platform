import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { MetricQueryResult, MetricQueryOptions } from '../repositories/metrics-repository.js';

const MAX_LIMIT = 10000;
const DEFAULT_LIMIT = 1000;

export interface MetricsRouterDeps {
  queryMetrics: (tenantId: string, opts: MetricQueryOptions) => Promise<MetricQueryResult[]>;
  agentExists: (agentId: string, tenantId: string) => Promise<boolean>;
}

function isValidIsoDate(value: string): boolean {
  const d = new Date(value);
  return !isNaN(d.getTime());
}

export function createMetricsRouter(deps: MetricsRouterDeps): RouterType {
  const router: RouterType = Router();

  // GET /agents/:id/metrics
  router.get('/agents/:id/metrics', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const agentId = req.params.id as string;

    // Validate required `from` param
    const from = req.query.from as string | undefined;
    if (!from) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Query parameter "from" is required' },
      });
      return;
    }
    if (!isValidIsoDate(from)) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Query parameter "from" must be a valid ISO 8601 date' },
      });
      return;
    }

    // Optional params
    const to = req.query.to as string | undefined;
    if (to && !isValidIsoDate(to)) {
      res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: 'Query parameter "to" must be a valid ISO 8601 date' },
      });
      return;
    }

    const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit as string) || DEFAULT_LIMIT));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const metric_name = req.query.type as string | undefined;

    try {
      // Check agent exists in tenant
      const exists = await deps.agentExists(agentId, tenantId);
      if (!exists) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Agent not found' } });
        return;
      }

      const opts: MetricQueryOptions = {
        agent_id: agentId,
        from,
        to,
        metric_name,
        limit,
        offset,
      };

      const rows = await deps.queryMetrics(tenantId, opts);

      res.json({
        data: rows,
        meta: { limit, offset, count: rows.length },
      });
    } catch (error) {
      console.error('[metrics] Error querying metrics:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to query metrics' } });
    }
  });

  return router;
}
