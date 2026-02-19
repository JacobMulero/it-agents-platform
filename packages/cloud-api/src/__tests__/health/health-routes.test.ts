import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createHealthRouter } from '../../health/health-routes.js';

describe('health-routes', () => {
  const mockCheckAll = vi.fn();
  const mockCheckReadiness = vi.fn();

  function buildApp() {
    const app = express();
    const router = createHealthRouter({
      checkAll: mockCheckAll,
      checkReadiness: mockCheckReadiness,
    });
    app.use(router);
    return app;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /health should return 200 when healthy', async () => {
    mockCheckAll.mockResolvedValue({
      status: 'healthy',
      checks: [
        { name: 'database', status: 'healthy', latency_ms: 5 },
      ],
    });

    const res = await request(buildApp()).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.checks).toHaveLength(1);
  });

  it('GET /health should return 200 when degraded', async () => {
    mockCheckAll.mockResolvedValue({
      status: 'degraded',
      checks: [
        { name: 'database', status: 'healthy', latency_ms: 5 },
        { name: 'openai', status: 'unhealthy', latency_ms: 5000, error: 'timeout' },
      ],
    });

    const res = await request(buildApp()).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('degraded');
  });

  it('GET /health should return 503 when unhealthy', async () => {
    mockCheckAll.mockResolvedValue({
      status: 'unhealthy',
      checks: [
        { name: 'database', status: 'unhealthy', latency_ms: 5000, error: 'down' },
      ],
    });

    const res = await request(buildApp()).get('/health');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('unhealthy');
  });

  it('GET /health/live should always return 200', async () => {
    const res = await request(buildApp()).get('/health/live');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('alive');
  });

  it('GET /health/ready should return 200 when ready', async () => {
    mockCheckReadiness.mockResolvedValue({
      status: 'healthy',
      checks: [
        { name: 'database', status: 'healthy', latency_ms: 5 },
        { name: 'service-bus', status: 'healthy', latency_ms: 10 },
      ],
    });

    const res = await request(buildApp()).get('/health/ready');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
  });

  it('GET /health/ready should return 503 when not ready', async () => {
    mockCheckReadiness.mockResolvedValue({
      status: 'degraded',
      checks: [
        { name: 'database', status: 'unhealthy', latency_ms: 5000, error: 'down' },
        { name: 'service-bus', status: 'healthy', latency_ms: 10 },
      ],
    });

    const res = await request(buildApp()).get('/health/ready');

    expect(res.status).toBe(503);
    expect(res.body.status).toBe('degraded');
  });
});
