import { describe, it, expect, vi } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createUpdatesRouter } from '../../routes/updates.js';
import type { UpdatesRouterDeps } from '../../routes/updates.js';

function createApp(overrides: Partial<UpdatesRouterDeps> = {}) {
  const deps: UpdatesRouterDeps = {
    triggerUpdate: vi.fn().mockResolvedValue({ updateId: 'update-1' }),
    triggerBulkUpdate: vi.fn().mockResolvedValue({
      results: [
        { agent_id: 'a1', status: 'notified', update_id: 'u1' },
        { agent_id: 'a2', status: 'failed', error: 'Agent not found' },
      ],
    }),
    processStatusReport: vi.fn().mockResolvedValue(undefined),
    getUpdates: vi.fn().mockResolvedValue([
      { id: 'update-1', version: '2.0.0', status: 'downloaded' },
    ]),
    ...overrides,
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as unknown as Record<string, string>).tenantId = 'tenant-1';
    next();
  });
  app.use('/api', createUpdatesRouter(deps));
  return app;
}

describe('updates routes', () => {
  it('POST /api/agents/:id/update should trigger update', async () => {
    const app = createApp();
    const res = await request(app).post('/api/agents/agent-1/update').send({
      version: '2.0.0',
      download_url: 'https://example.com/agent-2.0.0.tar.gz',
      checksum_sha256: 'abc123',
    });

    expect(res.status).toBe(200);
    expect(res.body.update_id).toBe('update-1');
  });

  it('POST /api/agents/:id/update should return 404 when agent not found', async () => {
    const app = createApp({
      triggerUpdate: vi.fn().mockRejectedValue(new Error('Agent not found')),
    });
    const res = await request(app).post('/api/agents/agent-1/update').send({
      version: '2.0.0',
      download_url: 'https://example.com/a.tar.gz',
      checksum_sha256: 'abc',
    });

    expect(res.status).toBe(404);
  });

  it('POST /api/agents/update should trigger bulk update', async () => {
    const app = createApp();
    const res = await request(app).post('/api/agents/update').send({
      agent_ids: ['a1', 'a2'],
      version: '2.0.0',
      download_url: 'https://example.com/a.tar.gz',
      checksum_sha256: 'abc',
    });

    expect(res.status).toBe(200);
    expect(res.body.results).toHaveLength(2);
  });

  it('GET /api/agents/:id/updates should return update history', async () => {
    const app = createApp();
    const res = await request(app).get('/api/agents/agent-1/updates');

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].version).toBe('2.0.0');
  });

  it('POST /api/updates/:id/status should process status report', async () => {
    const app = createApp();
    const res = await request(app).post('/api/updates/update-1/status').send({
      status: 'downloaded',
    });

    expect(res.status).toBe(200);
    expect(res.body.ok).toBe(true);
  });
});
