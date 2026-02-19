import { describe, it, expect, vi, beforeEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import {
  correlationMiddleware,
  getCorrelationId,
} from '../../observability/correlation-middleware.js';

describe('correlation-middleware', () => {
  function buildApp() {
    const app = express();
    app.use(correlationMiddleware);
    app.get('/test', (_req, res) => {
      const correlationId = getCorrelationId();
      res.json({ correlationId });
    });
    return app;
  }

  it('should pass through existing X-Correlation-ID header', async () => {
    const res = await request(buildApp())
      .get('/test')
      .set('X-Correlation-ID', 'my-trace-123');

    expect(res.headers['x-correlation-id']).toBe('my-trace-123');
    expect(res.body.correlationId).toBe('my-trace-123');
  });

  it('should generate UUID when no X-Correlation-ID header', async () => {
    const res = await request(buildApp()).get('/test');

    expect(res.headers['x-correlation-id']).toBeDefined();
    expect(res.body.correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('should make correlation ID available via getCorrelationId()', async () => {
    const res = await request(buildApp())
      .get('/test')
      .set('X-Correlation-ID', 'trace-456');

    expect(res.body.correlationId).toBe('trace-456');
  });
});
