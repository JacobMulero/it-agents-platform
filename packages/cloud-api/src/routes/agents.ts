import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';

export function createAgentsRouter(pool: pg.Pool): RouterType {
  const router: RouterType = Router();

  router.get('/agents', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'No tenant context' },
      });
      return;
    }

    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize as string) || 20));
    const offset = (page - 1) * pageSize;

    try {
      const [agents, countResult] = await withTenantContext(
        pool,
        tenantId,
        async (client) => {
          const agentsRes = await client.query(
            'SELECT * FROM agents ORDER BY created_at DESC LIMIT $1 OFFSET $2',
            [pageSize, offset],
          );
          const countRes = await client.query('SELECT COUNT(*)::int AS total FROM agents');
          return [agentsRes.rows, countRes.rows[0]] as const;
        },
      );

      res.json({
        data: agents,
        meta: { total: countResult.total, page, pageSize },
      });
    } catch (error) {
      console.error('[agents] Error listing agents:', error);
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to list agents' },
      });
    }
  });

  router.get('/agents/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'No tenant context' },
      });
      return;
    }

    const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const agentId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    if (!UUID_RE.test(agentId)) {
      res.status(404).json({
        error: { code: 'NOT_FOUND', message: 'Agent not found' },
      });
      return;
    }

    try {
      const agent = await withTenantContext(pool, tenantId, async (client) => {
        const result = await client.query('SELECT * FROM agents WHERE id = $1', [agentId]);
        return result.rows[0] ?? null;
      });

      if (!agent) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Agent not found' },
        });
        return;
      }

      res.json({ data: agent });
    } catch (error) {
      console.error('[agents] Error getting agent:', error);
      res.status(500).json({
        error: { code: 'INTERNAL_ERROR', message: 'Failed to get agent' },
      });
    }
  });

  return router;
}
