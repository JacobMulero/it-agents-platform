import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createAuthMiddleware } from '../../middleware/auth.js';

// Create a minimal app with auth middleware for testing
function createTestApp(verifyToken?: (token: string) => Promise<Record<string, unknown>>) {
  const app = express();
  const authMiddleware = createAuthMiddleware(verifyToken);
  app.use(authMiddleware);
  app.get('/protected', (req, res) => {
    res.json({ auth: req.auth });
  });
  return app;
}

describe('auth middleware', () => {
  it('should return 401 when Authorization header is missing', async () => {
    const app = createTestApp();
    const res = await request(app).get('/protected');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
    expect(res.body.error.message).toContain('authorization');
  });

  it('should return 401 when token is invalid', async () => {
    const verifyToken = vi.fn().mockRejectedValue(new Error('invalid token'));
    const app = createTestApp(verifyToken);

    const res = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer invalid-token');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('should inject auth claims and call next when token is valid', async () => {
    const verifyToken = vi.fn().mockResolvedValue({
      oid: 'user-oid-123',
      tid: 'entra-tid-456',
      preferred_username: 'user@test.com',
    });
    const app = createTestApp(verifyToken);

    const res = await request(app)
      .get('/protected')
      .set('Authorization', 'Bearer valid-token');

    expect(res.status).toBe(200);
    expect(res.body.auth).toEqual({
      oid: 'user-oid-123',
      tid: 'entra-tid-456',
      email: 'user@test.com',
    });
  });
});
