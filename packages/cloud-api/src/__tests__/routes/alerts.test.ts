import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createAlertsRouter } from '../../routes/alerts.js';
import type { Alert } from '@it-agents/shared';

const TENANT_ID = 'aaaaaaaa-0000-0000-0000-111111111111';

const sampleAlert: Alert = {
  id: 'alert-1',
  tenant_id: TENANT_ID,
  agent_id: 'agent-1',
  rule_id: 'rule-1',
  status: 'active',
  severity: 'critical',
  metric_name: 'cpu.usage_percent',
  metric_value: 95,
  threshold_value: 90,
  message: 'CPU usage above 90%',
  ai_analysis: null,
  analyzed_at: null,
  analysis_command_id: null,
  remediation_status: null,
  remediation_error: null,
  flap_count: 0,
  fired_at: '2026-02-18T10:00:00Z',
  resolved_at: null,
  resolved_by: null,
  acknowledged_at: null,
  acknowledged_by: null,
  created_at: '2026-02-18T10:00:00Z',
};

function createTestApp(deps: Partial<Parameters<typeof createAlertsRouter>[0]> = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    next();
  });

  const router = createAlertsRouter({
    listAlerts: vi.fn().mockResolvedValue([sampleAlert]),
    findAlert: vi.fn().mockResolvedValue(sampleAlert),
    acknowledgeAlert: vi.fn().mockResolvedValue({ ...sampleAlert, status: 'acknowledged', acknowledged_at: '2026-02-18T11:00:00Z' }),
    ...deps,
  });
  app.use(router);
  return app;
}

describe('alerts routes', () => {
  it('GET /alerts should return list with ai_analysis field', async () => {
    const alertWithAnalysis = { ...sampleAlert, ai_analysis: 'High CPU from pid 1234', analyzed_at: '2026-02-18T10:05:00Z' };
    const app = createTestApp({ listAlerts: vi.fn().mockResolvedValue([alertWithAnalysis]) });

    const res = await request(app).get('/alerts?status=active');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].ai_analysis).toBe('High CPU from pid 1234');
  });

  it('GET /alerts should return empty array when no alerts', async () => {
    const app = createTestApp({ listAlerts: vi.fn().mockResolvedValue([]) });

    const res = await request(app).get('/alerts');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(0);
  });

  it('POST /alerts/:id/acknowledge should return acknowledged alert', async () => {
    const app = createTestApp();

    const res = await request(app).post('/alerts/alert-1/acknowledge');

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('acknowledged');
  });

  it('POST /alerts/:id/acknowledge should return 404 when not found', async () => {
    const app = createTestApp({ findAlert: vi.fn().mockResolvedValue(null) });

    const res = await request(app).post('/alerts/nonexistent/acknowledge');

    expect(res.status).toBe(404);
  });
});
