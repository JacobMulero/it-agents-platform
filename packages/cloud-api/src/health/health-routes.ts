import { Router } from 'express';
import type { HealthStatus } from './health-check-service.js';

export interface HealthRouterDeps {
  checkAll: () => Promise<HealthStatus>;
  checkReadiness: () => Promise<HealthStatus>;
}

export function createHealthRouter(deps: HealthRouterDeps): Router {
  const router = Router();

  router.get('/health', async (_req, res) => {
    const result = await deps.checkAll();
    const statusCode = result.status === 'unhealthy' ? 503 : 200;
    res.status(statusCode).json(result);
  });

  router.get('/health/live', (_req, res) => {
    res.json({ status: 'alive' });
  });

  router.get('/health/ready', async (_req, res) => {
    const result = await deps.checkReadiness();
    const statusCode = result.status === 'healthy' ? 200 : 503;
    res.status(statusCode).json(result);
  });

  return router;
}
