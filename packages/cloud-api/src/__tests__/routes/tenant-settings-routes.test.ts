import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTenantSettingsRouter } from '../../routes/tenant-settings-routes.js';

describe('tenant-settings-routes', () => {
  const mockGetPolicy = vi.fn();
  const mockUpdatePolicy = vi.fn();
  let app: express.Express;

  beforeEach(() => {
    vi.clearAllMocks();
    app = express();
    app.use(express.json());
    // Mock auth middleware: set tenantId and role
    app.use((req, _res, next) => {
      req.tenantId = 'tenant-1';
      req.userRole = 'admin';
      next();
    });
    app.use(createTenantSettingsRouter({ getPolicy: mockGetPolicy, updatePolicy: mockUpdatePolicy }));
  });

  it('GET /tenant/settings/approval-policy should return policy', async () => {
    mockGetPolicy.mockResolvedValueOnce({ mode: 'critical-only', default_timeout_minutes: 60 });
    const res = await request(app).get('/tenant/settings/approval-policy');
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('critical-only');
  });

  it('PUT /tenant/settings/approval-policy with valid body should update', async () => {
    const policy = { mode: 'always-ask', default_timeout_minutes: 30 };
    mockUpdatePolicy.mockResolvedValueOnce(policy);
    const res = await request(app)
      .put('/tenant/settings/approval-policy')
      .send(policy);
    expect(res.status).toBe(200);
    expect(res.body.data.mode).toBe('always-ask');
  });

  it('PUT with invalid mode should return 400', async () => {
    const res = await request(app)
      .put('/tenant/settings/approval-policy')
      .send({ mode: 'invalid', default_timeout_minutes: 60 });
    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  it('PUT with operator role should return 403', async () => {
    // Override role to operator
    const appOp = express();
    appOp.use(express.json());
    appOp.use((req, _res, next) => {
      req.tenantId = 'tenant-1';
      req.userRole = 'operator';
      next();
    });
    appOp.use(createTenantSettingsRouter({ getPolicy: mockGetPolicy, updatePolicy: mockUpdatePolicy }));

    const res = await request(appOp)
      .put('/tenant/settings/approval-policy')
      .send({ mode: 'always-ask', default_timeout_minutes: 60 });
    expect(res.status).toBe(403);
  });
});
