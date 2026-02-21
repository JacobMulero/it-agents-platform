import { Router } from 'express';
import type { Request, Response } from 'express';

export interface UsersRouterDeps {
  invite: (tenantId: string, email: string, role: string) => Promise<{ id: string; email: string; role: string }>;
  listUsers: (tenantId: string) => Promise<unknown[]>;
  changeRole: (tenantId: string, userId: string, newRole: string) => Promise<{ id: string; role: string }>;
  remove: (tenantId: string, userId: string) => Promise<void>;
  getMe: (tenantId: string, userId: string) => Promise<unknown | null>;
}

export function createUsersRouter(deps: UsersRouterDeps): Router {
  const router = Router();

  // GET /users/me - must be before /users/:id
  router.get('/users/me', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const userId = (req as unknown as Record<string, string>).userId;
    try {
      const user = await deps.getMe(tenantId, userId);
      res.json(user);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // GET /users
  router.get('/users', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    try {
      const users = await deps.listUsers(tenantId);
      res.json(users);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      res.status(500).json({ error: msg });
    }
  });

  // POST /users
  router.post('/users', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const { email, role } = req.body;

    try {
      const user = await deps.invite(tenantId, email, role);
      res.status(201).json(user);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('not found in Azure Entra ID')) {
        res.status(422).json({ error: msg });
        return;
      }
      if (msg.includes('already exists')) {
        res.status(409).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // PUT /users/:id
  router.put('/users/:id', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const { role } = req.body;

    try {
      const result = await deps.changeRole(tenantId, req.params.id as string, role);
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('last admin')) {
        res.status(409).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  // DELETE /users/:id
  router.delete('/users/:id', async (req: Request, res: Response) => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;

    try {
      await deps.remove(tenantId, req.params.id as string);
      res.status(204).send();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      if (msg.includes('last admin')) {
        res.status(409).json({ error: msg });
        return;
      }
      res.status(500).json({ error: msg });
    }
  });

  return router;
}
