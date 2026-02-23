import type { Request, Response, NextFunction } from 'express';
import type { RateLimitService } from '../services/rate-limits/rate-limit-service.js';

export function createRateLimitMiddleware(rateLimiter: RateLimitService) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      next();
      return;
    }

    try {
      const decision = await rateLimiter.checkApiLimit(tenantId);
      if (!decision.allowed) {
        res.setHeader('Retry-After', String(decision.retryAfterSeconds));
        res.status(429).json({
          error: {
            code: 'RATE_LIMITED',
            message: 'Rate limit exceeded',
          },
        });
        return;
      }
    } catch (error) {
      // Fail-open to avoid blocking traffic if rate limiter errors
      // logger is handled inside RateLimitService
    }

    next();
  };
}
