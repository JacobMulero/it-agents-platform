import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createRequestLoggerMiddleware } from '../../observability/request-logger-middleware.js';

describe('request-logger-middleware', () => {
  const mockLog = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  function buildApp() {
    const app = express();
    app.use(createRequestLoggerMiddleware({ log: mockLog }));
    app.get('/test', (_req, res) => res.json({ ok: true }));
    app.post('/fail', (_req, res) => res.status(500).json({ error: 'boom' }));
    return app;
  }

  it('should log completed request with method, path, status, duration', async () => {
    await request(buildApp()).get('/test');

    expect(mockLog).toHaveBeenCalledTimes(1);
    const logEntry = mockLog.mock.calls[0][0];
    expect(logEntry.method).toBe('GET');
    expect(logEntry.path).toBe('/test');
    expect(logEntry.status_code).toBe(200);
    expect(logEntry.duration_ms).toBeGreaterThanOrEqual(0);
  });

  it('should log 500 responses', async () => {
    await request(buildApp()).post('/fail');

    const logEntry = mockLog.mock.calls[0][0];
    expect(logEntry.method).toBe('POST');
    expect(logEntry.path).toBe('/fail');
    expect(logEntry.status_code).toBe(500);
  });

  it('should skip logging for health check paths', async () => {
    const app = express();
    app.use(createRequestLoggerMiddleware({ log: mockLog, skipPaths: ['/health'] }));
    app.get('/health', (_req, res) => res.json({ status: 'ok' }));
    app.get('/test', (_req, res) => res.json({ ok: true }));

    await request(app).get('/health');
    expect(mockLog).not.toHaveBeenCalled();

    await request(app).get('/test');
    expect(mockLog).toHaveBeenCalledTimes(1);
  });
});
