import type { Request, Response, NextFunction } from 'express';

export function createSuperAdminMiddleware(platformAdminGroupId: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const groups = (req as unknown as Record<string, string[]>).userGroups || [];

    if (!groups.includes(platformAdminGroupId)) {
      res.status(403).json({ error: 'Forbidden: platform admin access required' });
      return;
    }

    next();
  };
}
