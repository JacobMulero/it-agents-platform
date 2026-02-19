import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createUsersRouter } from '../../routes/users.js';
import type { UsersRouterDeps } from '../../routes/users.js';

function createApp(overrides: Partial<UsersRouterDeps> = {}) {
  const deps: UsersRouterDeps = {
    invite: vi.fn().mockResolvedValue({ id: 'user-1', email: 'new@co.com', role: 'operator' }),
    listUsers: vi.fn().mockResolvedValue([
      { id: 'user-1', email: 'admin@co.com', display_name: 'Admin', role: 'admin', created_at: '2026-01-01' },
      { id: 'user-2', email: 'op@co.com', display_name: 'Operator', role: 'operator', created_at: '2026-01-02' },
    ]),
    changeRole: vi.fn().mockResolvedValue({ id: 'user-2', role: 'viewer' }),
    remove: vi.fn().mockResolvedValue(undefined),
    getMe: vi.fn().mockResolvedValue({ id: 'user-1', email: 'admin@co.com', role: 'admin' }),
    ...overrides,
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as Record<string, string>).tenantId = 'tenant-1';
    (req as unknown as Record<string, string>).userId = 'user-1';
    next();
  });
  app.use('/api', createUsersRouter(deps));
  return { app, deps };
}

describe('users routes', () => {
  it('GET /api/users should return user list', async () => {
    const { app } = createApp();
    const res = await request(app).get('/api/users');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body[0].email).toBe('admin@co.com');
  });

  it('POST /api/users should invite user and return 201', async () => {
    const { app, deps } = createApp();
    const res = await request(app).post('/api/users').send({ email: 'new@co.com', role: 'operator' });

    expect(res.status).toBe(201);
    expect(res.body.email).toBe('new@co.com');
    expect(deps.invite).toHaveBeenCalledWith('tenant-1', 'new@co.com', 'operator');
  });

  it('POST /api/users should return 422 when invite fails with Entra error', async () => {
    const { app } = createApp({
      invite: vi.fn().mockRejectedValue(new Error('User new@co.com not found in Azure Entra ID')),
    });
    const res = await request(app).post('/api/users').send({ email: 'new@co.com', role: 'operator' });

    expect(res.status).toBe(422);
    expect(res.body.error).toContain('not found in Azure Entra ID');
  });

  it('POST /api/users should return 409 when user already exists', async () => {
    const { app } = createApp({
      invite: vi.fn().mockRejectedValue(new Error('User op@co.com already exists in this tenant')),
    });
    const res = await request(app).post('/api/users').send({ email: 'op@co.com', role: 'operator' });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('already exists');
  });

  it('PUT /api/users/:id should change role', async () => {
    const { app, deps } = createApp();
    const res = await request(app).put('/api/users/user-2').send({ role: 'viewer' });

    expect(res.status).toBe(200);
    expect(res.body.role).toBe('viewer');
    expect(deps.changeRole).toHaveBeenCalledWith('tenant-1', 'user-2', 'viewer');
  });

  it('PUT /api/users/:id should return 409 when last admin', async () => {
    const { app } = createApp({
      changeRole: vi.fn().mockRejectedValue(new Error('Cannot modify the last admin of the tenant')),
    });
    const res = await request(app).put('/api/users/user-1').send({ role: 'viewer' });

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('last admin');
  });

  it('DELETE /api/users/:id should remove user and return 204', async () => {
    const { app, deps } = createApp();
    const res = await request(app).delete('/api/users/user-2');

    expect(res.status).toBe(204);
    expect(deps.remove).toHaveBeenCalledWith('tenant-1', 'user-2');
  });

  it('DELETE /api/users/:id should return 409 when last admin', async () => {
    const { app } = createApp({
      remove: vi.fn().mockRejectedValue(new Error('Cannot modify the last admin of the tenant')),
    });
    const res = await request(app).delete('/api/users/user-1');

    expect(res.status).toBe(409);
    expect(res.body.error).toContain('last admin');
  });

  it('GET /api/users/me should return current user', async () => {
    const { app, deps } = createApp();
    const res = await request(app).get('/api/users/me');

    expect(res.status).toBe(200);
    expect(res.body.email).toBe('admin@co.com');
    expect(deps.getMe).toHaveBeenCalledWith('tenant-1', 'user-1');
  });
});
