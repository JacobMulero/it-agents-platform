import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { createRbacMiddleware } from '../../middleware/rbac.js';
import type { RbacDeps } from '../../middleware/rbac.js';

function createMockReqRes(userRole: string | null) {
  const req = { userId: 'user-1', tenantId: 'tenant-1' } as unknown as Request;
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
  } as unknown as Response;
  const next = vi.fn() as NextFunction;
  const deps: RbacDeps = {
    getUserRole: vi.fn().mockResolvedValue(userRole),
  };
  return { req, res, next, deps };
}

describe('rbac middleware', () => {
  it('should call next() when user has permitted role', async () => {
    const { req, res, next, deps } = createMockReqRes('admin');
    const middleware = createRbacMiddleware(['admin'], deps);
    await middleware(req, res, next);
    expect(next).toHaveBeenCalled();
  });

  it('should return 403 when user role is not permitted', async () => {
    const { req, res, next, deps } = createMockReqRes('viewer');
    const middleware = createRbacMiddleware(['admin', 'operator'], deps);
    await middleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it('should return 403 when user not found in DB', async () => {
    const { req, res, next, deps } = createMockReqRes(null);
    const middleware = createRbacMiddleware(['admin'], deps);
    await middleware(req, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('should allow any authenticated user when all roles permitted', async () => {
    const { req, res, next, deps } = createMockReqRes('viewer');
    const middleware = createRbacMiddleware(['admin', 'operator', 'viewer'], deps);
    await middleware(req, res, next);
    expect(next).toHaveBeenCalled();
  });
});
