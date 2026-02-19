import type { Request, Response, NextFunction } from 'express';

type UserRole = 'admin' | 'operator' | 'viewer';

export interface RbacDeps {
  getUserRole: (tenantId: string, userId: string) => Promise<string | null>;
}

export function createRbacMiddleware(allowedRoles: UserRole[], deps: RbacDeps) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenantId = (req as unknown as Record<string, string>).tenantId;
    const userId = (req as unknown as Record<string, string>).userId;

    const role = await deps.getUserRole(tenantId, userId);

    if (!role || !allowedRoles.includes(role as UserRole)) {
      res.status(403).json({ error: 'Forbidden: insufficient permissions' });
      return;
    }

    next();
  };
}
