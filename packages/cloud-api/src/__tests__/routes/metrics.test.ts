import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createMetricsRouter } from '../../routes/metrics.js';
import type { MetricQueryResult } from '../../repositories/metrics-repository.js';

const TENANT_ID = 'aaaaaaaa-0000-0000-0000-111111111111';
const AGENT_ID = 'bbbbbbbb-0000-0000-0000-222222222222';

const sampleMetric: MetricQueryResult = {
  id: '1',
  tenant_id: TENANT_ID,
  agent_id: AGENT_ID,
  metric_name: 'cpu.usage_percent',
  metric_value: 45.5,
  metric_unit: 'percent',
  source: 'native',
  tags: {},
  anomalies: [],
  collected_at: '2026-02-18T10:00:00.000Z',
  received_at: '2026-02-18T10:00:01.000Z',
};

function createTestApp(queryMetricsMock: ReturnType<typeof vi.fn>, agentExistsMock: ReturnType<typeof vi.fn>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    next();
  });

  const router = createMetricsRouter({
    queryMetrics: queryMetricsMock,
    agentExists: agentExistsMock,
  });
  app.use(router);
  return app;
}

describe('metrics-routes', () => {
  describe('GET /agents/:id/metrics', () => {
    it('should return 200 with metrics array when agent exists', async () => {
      const queryMock = vi.fn().mockResolvedValue([sampleMetric]);
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(`/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].metric_name).toBe('cpu.usage_percent');
      expect(res.body.meta).toBeDefined();
    });

    it('should return 400 when from parameter is missing', async () => {
      const queryMock = vi.fn();
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(`/agents/${AGENT_ID}/metrics`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 404 when agent does not exist', async () => {
      const queryMock = vi.fn();
      const agentMock = vi.fn().mockResolvedValue(false);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(`/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z`);

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });

    it('should filter by metric type when type parameter is provided', async () => {
      const queryMock = vi.fn().mockResolvedValue([sampleMetric]);
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(
        `/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z&type=cpu.usage_percent`,
      );

      expect(res.status).toBe(200);
      expect(queryMock).toHaveBeenCalledWith(
        TENANT_ID,
        expect.objectContaining({ metric_name: 'cpu.usage_percent' }),
      );
    });

    it('should limit max results to 10000', async () => {
      const queryMock = vi.fn().mockResolvedValue([]);
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      await request(app).get(`/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z&limit=99999`);

      expect(queryMock).toHaveBeenCalledWith(
        TENANT_ID,
        expect.objectContaining({ limit: 10000 }),
      );
    });

    it('should return empty array when no metrics found', async () => {
      const queryMock = vi.fn().mockResolvedValue([]);
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(`/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });

    it('should return 400 when from is not a valid ISO date', async () => {
      const queryMock = vi.fn();
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      const res = await request(app).get(`/agents/${AGENT_ID}/metrics?from=not-a-date`);

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should pass offset for pagination', async () => {
      const queryMock = vi.fn().mockResolvedValue([]);
      const agentMock = vi.fn().mockResolvedValue(true);
      const app = createTestApp(queryMock, agentMock);

      await request(app).get(`/agents/${AGENT_ID}/metrics?from=2026-02-18T00:00:00Z&offset=50`);

      expect(queryMock).toHaveBeenCalledWith(
        TENANT_ID,
        expect.objectContaining({ offset: 50 }),
      );
    });
  });
});
