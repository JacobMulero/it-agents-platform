import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { InventorySearchResult } from '../services/inventory/inventory-service.js';

export interface InventoryRouterDeps {
  getLatestSnapshot: (tenantId: string, agentId: string) => Promise<{ snapshot: unknown; summary: Record<string, number>; collected_at: string } | null>;
  listChangeHistory: (tenantId: string, agentId: string, opts: { limit?: number; offset?: number }) => Promise<{ rows: unknown[]; total: number }>;
  searchInventory: (tenantId: string, term: string) => Promise<InventorySearchResult[]>;
}

export function createInventoryRouter(deps: InventoryRouterDeps): RouterType {
  const router: RouterType = Router();

  router.get('/agents/:id/inventory', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const data = await deps.getLatestSnapshot(tenantId, req.params.id as string);
      if (!data) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Inventory not found' } });
        return;
      }
      res.json({ data });
    } catch (error) {
      console.error('[inventory] Error getting snapshot:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get inventory snapshot' } });
    }
  });

  router.get('/agents/:id/inventory/history', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit as string) || 50));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

    try {
      const { rows, total } = await deps.listChangeHistory(tenantId, req.params.id as string, { limit, offset });
      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[inventory] Error listing history:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list inventory history' } });
    }
  });

  router.get('/inventory/search', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const term = (req.query.package as string | undefined) ?? (req.query.service as string | undefined);
    if (!term) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Query parameter "package" is required' } });
      return;
    }

    try {
      const results = await deps.searchInventory(tenantId, term);
      res.json({ data: results });
    } catch (error) {
      console.error('[inventory] Error searching inventory:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to search inventory' } });
    }
  });

  return router;
}
