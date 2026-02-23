import { Router, type Request, type Response } from 'express';
import type { TenantUsageSummary } from '../services/rate-limits/rate-limit-service.js';

export interface TenantUsageRouterDeps {
  getUsage: (tenantId: string) => Promise<TenantUsageSummary>;
}

export function createTenantUsageRouter(deps: TenantUsageRouterDeps): Router {
  const router = Router();

  router.get('/tenants/:id/usage', async (req: Request, res: Response) => {
    if (req.userRole !== 'admin') {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Admin role required' } });
      return;
    }

    const tenantId = req.params.id as string;

    try {
      const usage = await deps.getUsage(tenantId);
      res.json({ data: usage });
    } catch (error) {
      console.error('[tenant-usage] Error getting usage:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get tenant usage' } });
    }
  });

  return router;
}
