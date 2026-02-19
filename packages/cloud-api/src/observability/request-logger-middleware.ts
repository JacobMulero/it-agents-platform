import type { Request, Response, NextFunction } from 'express';

export interface RequestLogEntry {
  method: string;
  path: string;
  status_code: number;
  duration_ms: number;
}

export interface RequestLoggerDeps {
  log: (entry: RequestLogEntry) => void;
  skipPaths?: string[];
}

export function createRequestLoggerMiddleware(deps: RequestLoggerDeps) {
  const skipPaths = new Set(deps.skipPaths ?? []);

  return (req: Request, res: Response, next: NextFunction): void => {
    if (skipPaths.has(req.path)) {
      next();
      return;
    }

    const start = Date.now();

    res.on('finish', () => {
      deps.log({
        method: req.method,
        path: req.path,
        status_code: res.statusCode,
        duration_ms: Date.now() - start,
      });
    });

    next();
  };
}
