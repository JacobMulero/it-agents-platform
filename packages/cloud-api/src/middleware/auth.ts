import type { Request, Response, NextFunction } from 'express';

type TokenVerifier = (token: string) => Promise<Record<string, unknown>>;

export function createAuthMiddleware(
  verifyToken?: TokenVerifier,
): (req: Request, res: Response, next: NextFunction) => void {
  return async (req: Request, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Missing authorization header' },
      });
      return;
    }

    const token = authHeader.slice(7);

    try {
      if (!verifyToken) {
        res.status(401).json({
          error: { code: 'UNAUTHORIZED', message: 'Token verifier not configured' },
        });
        return;
      }

      const claims = await verifyToken(token);
      req.auth = {
        oid: claims.oid as string,
        tid: claims.tid as string,
        email: (claims.preferred_username as string) ?? '',
      };
      next();
    } catch {
      res.status(401).json({
        error: { code: 'UNAUTHORIZED', message: 'Invalid or expired token' },
      });
    }
  };
}
