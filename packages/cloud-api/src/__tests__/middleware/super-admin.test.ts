import { describe, it, expect, vi } from 'vitest';
import type { Request, Response, NextFunction } from 'express';
import { createSuperAdminMiddleware } from '../../middleware/super-admin.js';

function createMockReqRes(groups: string[] = []) {
  const req = { userGroups: groups } as unknown as Request;
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as unknown as Response;
  const next = vi.fn() as NextFunction;
  return { req, res, next };
}

describe('super-admin middleware', () => {
  const middleware = createSuperAdminMiddleware('platform-admins-group-id');

  it('should call next when user belongs to platform admin group', async () => {
    const { req, res, next } = createMockReqRes(['platform-admins-group-id', 'other-group']);

    await middleware(req, res, next);

    expect(next).toHaveBeenCalled();
  });

  it('should return 403 when user does not belong to platform admin group', async () => {
    const { req, res, next } = createMockReqRes(['other-group']);

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });

  it('should return 403 when user has no groups', async () => {
    const { req, res, next } = createMockReqRes([]);

    await middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(403);
  });
});
