import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createAuditRouter } from '../../routes/audit-routes.js';
import type { AuditRouterDeps } from '../../routes/audit-routes.js';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';

const mockLog = {
  id: 'audit-1',
  tenant_id: TENANT_ID,
  approval_request_id: 'req-1',
  event_type: 'decision_made',
  actor_id: 'user-1',
  actor_email: 'admin@test.local',
  actor_display_name: 'Admin User',
  snapshot: { approval_request: { action: 'test' } },
  created_at: '2026-02-19T00:00:00Z',
};

function createTestApp(overrides: Partial<AuditRouterDeps> = {}, role = 'admin') {
  const deps: AuditRouterDeps = {
    findAuditLogs: vi.fn().mockResolvedValue([mockLog]),
    ...overrides,
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    req.userId = 'user-1';
    req.userRole = role;
    next();
  });
  app.use(createAuditRouter(deps));
  return { app, deps };
}

describe('audit routes', () => {
  it('GET /api/audit/approvals should return audit logs for admin', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/audit/approvals');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].event_type).toBe('decision_made');
  });

  it('GET /api/audit/approvals should return 403 for non-admin', async () => {
    const { app } = createTestApp({}, 'operator');
    const res = await request(app).get('/api/audit/approvals');
    expect(res.status).toBe(403);
  });

  it('GET /api/audit/approvals should pass filters to findAuditLogs', async () => {
    const { app, deps } = createTestApp();
    await request(app).get('/api/audit/approvals?event_type=decision_made&limit=50');
    expect(deps.findAuditLogs).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({
        eventType: 'decision_made',
        limit: 50,
      }),
    );
  });

  it('GET /api/audit/approvals should clamp limit to max 100', async () => {
    const { app, deps } = createTestApp();
    await request(app).get('/api/audit/approvals?limit=500');
    expect(deps.findAuditLogs).toHaveBeenCalledWith(
      TENANT_ID,
      expect.objectContaining({ limit: 100 }),
    );
  });
});
