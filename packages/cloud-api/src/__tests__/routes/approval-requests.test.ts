import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createApprovalRequestsRouter } from '../../routes/approval-requests.js';
import type { ApprovalRequestsRouterDeps } from '../../routes/approval-requests.js';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';

const pendingRequest = {
  id: 'req-1',
  agent_id: 'agent-1',
  tenant_id: TENANT_ID,
  action: 'rm -rf /tmp',
  context: { trigger: 'cron' },
  risk_level: 'high',
  status: 'pending',
  timeout_at: '2026-02-19T01:00:00Z',
  decided_by: null,
  decided_at: null,
  decision_comment: null,
  created_at: '2026-02-19T00:00:00Z',
  updated_at: '2026-02-19T00:00:00Z',
};

function createTestApp(overrides: Partial<ApprovalRequestsRouterDeps> = {}) {
  const deps: ApprovalRequestsRouterDeps = {
    findPendingByTenant: vi.fn().mockResolvedValue([pendingRequest]),
    findApprovalById: vi.fn().mockResolvedValue(pendingRequest),
    processDecision: vi.fn().mockResolvedValue({ ok: true, data: { ...pendingRequest, status: 'approved' } }),
    ...overrides,
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    req.userId = 'user-1';
    next();
  });
  app.use(createApprovalRequestsRouter(deps));
  return { app, deps };
}

describe('approval-requests routes', () => {
  it('GET /api/approval-requests should return pending requests', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/approval-requests?status=pending');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].action).toBe('rm -rf /tmp');
  });

  it('GET /api/approval-requests/:id should return single request', async () => {
    const { app } = createTestApp();
    const res = await request(app).get('/api/approval-requests/req-1');
    expect(res.status).toBe(200);
    expect(res.body.id).toBe('req-1');
  });

  it('GET /api/approval-requests/:id should return 404 if not found', async () => {
    const { app } = createTestApp({
      findApprovalById: vi.fn().mockResolvedValue(null),
    });
    const res = await request(app).get('/api/approval-requests/nonexistent');
    expect(res.status).toBe(404);
  });

  it('PUT /api/approval-requests/:id/decide should approve request', async () => {
    const { app, deps } = createTestApp();
    const res = await request(app)
      .put('/api/approval-requests/req-1/decide')
      .send({ decision: 'approved', comment: 'LGTM' });
    expect(res.status).toBe(200);
    expect(deps.processDecision).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      requestId: 'req-1',
      decision: 'approved',
      decidedBy: 'user-1',
      comment: 'LGTM',
    });
  });

  it('PUT /api/approval-requests/:id/decide should return 400 for invalid decision', async () => {
    const { app } = createTestApp();
    const res = await request(app)
      .put('/api/approval-requests/req-1/decide')
      .send({ decision: 'maybe' });
    expect(res.status).toBe(400);
  });

  it('PUT /api/approval-requests/:id/decide should return error for expired request', async () => {
    const { app } = createTestApp({
      processDecision: vi.fn().mockResolvedValue({ ok: false, error: 'request_expired' }),
    });
    const res = await request(app)
      .put('/api/approval-requests/req-1/decide')
      .send({ decision: 'approved' });
    expect(res.status).toBe(409);
  });
});
