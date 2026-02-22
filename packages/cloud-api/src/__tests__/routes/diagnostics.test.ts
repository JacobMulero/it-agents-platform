import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createDiagnosticsRouter } from '../../routes/diagnostics.js';
import type { DiagnosticsRouterDeps } from '../../routes/diagnostics.js';

function createApp(overrides: Partial<DiagnosticsRouterDeps> = {}) {
  const deps: DiagnosticsRouterDeps = {
    runDiagnostic: vi.fn().mockResolvedValue({ status: 'success', diagnosticId: 'diag-1' }),
    listDiagnostics: vi.fn().mockResolvedValue([
      { id: 'diag-1', status: 'completed', created_at: '2026-02-19T00:00:00Z' },
    ]),
    getDiagnostic: vi.fn().mockResolvedValue({
      id: 'diag-1',
      status: 'completed',
      ai_response: { summary: 'OK' },
      actions: [],
    }),
    updateActionStatus: vi.fn().mockResolvedValue({ id: 'action-1', status: 'accepted' }),
    executeRecommendation: vi.fn().mockResolvedValue({ status: 'executing', commandId: 'cmd-1' }),
    ...overrides,
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as Record<string, string>).tenantId = 'tenant-1';
    next();
  });
  app.use('/api', createDiagnosticsRouter(deps));
  return app;
}

describe('diagnostics routes', () => {
  it('POST /api/agents/:id/diagnostics should return 202 with diagnostic_id', async () => {
    const app = createApp();
    const res = await request(app).post('/api/agents/agent-1/diagnostics').send({});

    expect(res.status).toBe(202);
    expect(res.body.diagnostic_id).toBe('diag-1');
  });

  it('POST /api/agents/:id/diagnostics should return 409 when conflict', async () => {
    const app = createApp({
      runDiagnostic: vi.fn().mockResolvedValue({ status: 'conflict' }),
    });
    const res = await request(app).post('/api/agents/agent-1/diagnostics').send({});

    expect(res.status).toBe(409);
  });

  it('GET /api/agents/:id/diagnostics should return list', async () => {
    const app = createApp();
    const res = await request(app).get('/api/agents/agent-1/diagnostics');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
  });

  it('GET /api/diagnostics/:id should return diagnostic detail', async () => {
    const app = createApp();
    const res = await request(app).get('/api/diagnostics/diag-1');

    expect(res.status).toBe(200);
    expect(res.body.id).toBe('diag-1');
  });

  it('PATCH /api/diagnostics/:id/actions/:idx should update action status', async () => {
    const app = createApp();
    const res = await request(app)
      .patch('/api/diagnostics/diag-1/actions/0')
      .send({ status: 'accepted' });

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('accepted');
  });

  it('GET /api/diagnostics/:id should return 404 when not found', async () => {
    const app = createApp({
      getDiagnostic: vi.fn().mockResolvedValue(null),
    });
    const res = await request(app).get('/api/diagnostics/not-found');

    expect(res.status).toBe(404);
  });
});
