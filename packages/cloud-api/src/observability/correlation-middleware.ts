import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

interface CorrelationStore {
  correlationId: string;
}

const correlationStorage = new AsyncLocalStorage<CorrelationStore>();

export function correlationMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const correlationId =
    (req.headers['x-correlation-id'] as string) ?? randomUUID();

  res.setHeader('X-Correlation-ID', correlationId);

  correlationStorage.run({ correlationId }, () => {
    next();
  });
}

export function getCorrelationId(): string | undefined {
  return correlationStorage.getStore()?.correlationId;
}
