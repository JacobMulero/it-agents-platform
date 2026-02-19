import { Router } from 'express';
import type { Request, Response } from 'express';

export interface TenantsRouterDeps {
  create: (input: { name: string; limits?: Record<string, number> }) => Promise<{ id: string; name: string }>;
  list: () => Promise<unknown[]>;
  getById: (id: string) => Promise<Record<string, unknown>>;
  update: (id: string, data: Record<string, unknown>) => Promise<{ id: string }>;
  remove: (id: string) => Promise<void>;
}

export function createTenantsRouter(deps: TenantsRouterDeps): Router {
  const router = Router();

  router.get('/tenants', async (_req: Request, res: Response) => {
    const tenants = await deps.list();
    res.json(tenants);
  });

  router.get('/tenants/:id', async (req: Request, res: Response) => {
    try {
      const tenant = await deps.getById(req.params.id as string);
      res.json(tenant);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('not found')) {
        res.status(404).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  router.post('/tenants', async (req: Request, res: Response) => {
    try {
      const tenant = await deps.create(req.body);
      res.status(201).json(tenant);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('already exists')) {
        res.status(409).json({ error: msg });
        return;
      }
      if (msg.includes('must be')) {
        res.status(400).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  router.put('/tenants/:id', async (req: Request, res: Response) => {
    try {
      const result = await deps.update(req.params.id as string, req.body);
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('must be')) {
        res.status(400).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  router.delete('/tenants/:id', async (req: Request, res: Response) => {
    await deps.remove(req.params.id as string);
    res.status(204).send();
  });

  return router;
}
