import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createAlertRulesRouter } from '../../routes/alert-rules.js';
import type { AlertRule } from '@it-agents/shared';

const TENANT_ID = 'aaaaaaaa-0000-0000-0000-111111111111';

const sampleRule: AlertRule = {
  id: 'rule-1',
  tenant_id: TENANT_ID,
  agent_id: null,
  name: 'High CPU',
  metric_name: 'cpu.usage_percent',
  type: 'threshold',
  condition: { type: 'threshold', operator: '>', value: 90 },
  duration_seconds: 300,
  severity: 'critical',
  enabled: true,
  auto_analyze: false,
  analysis_prompt: null,
  last_analysis_at: null,
  remediation_runbook_id: null,
  remediation_policy: 'notify-only',
  remediation_cooldown_minutes: 30,
  created_at: '2026-02-18T00:00:00Z',
  updated_at: '2026-02-18T00:00:00Z',
};

function createTestApp(deps: Partial<Parameters<typeof createAlertRulesRouter>[0]> = {}) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    next();
  });

  const router = createAlertRulesRouter({
    insertRule: vi.fn().mockResolvedValue(sampleRule),
    listRules: vi.fn().mockResolvedValue([sampleRule]),
    findRule: vi.fn().mockResolvedValue(sampleRule),
    updateRule: vi.fn().mockResolvedValue(sampleRule),
    deleteRule: vi.fn().mockResolvedValue(true),
    ...deps,
  });
  app.use(router);
  return app;
}

describe('alert-rules routes', () => {
  it('POST /alert-rules should return 201 with created rule', async () => {
    const app = createTestApp();

    const res = await request(app)
      .post('/alert-rules')
      .send({
        name: 'High CPU',
        metric_name: 'cpu.usage_percent',
        type: 'threshold',
        condition: { type: 'threshold', operator: '>', value: 90 },
        duration_seconds: 300,
        severity: 'critical',
        auto_analyze: true,
      });

    expect(res.status).toBe(201);
    expect(res.body.data.name).toBe('High CPU');
  });

  it('POST /alert-rules should return 400 for invalid input', async () => {
    const app = createTestApp();

    const res = await request(app)
      .post('/alert-rules')
      .send({ name: '', metric_name: 'cpu', type: 'threshold', condition: {}, duration_seconds: 10, severity: 'info' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /alert-rules should return list of rules', async () => {
    const app = createTestApp();

    const res = await request(app).get('/alert-rules');

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].auto_analyze).toBe(false);
  });

  it('GET /alert-rules/:id should return 404 when not found', async () => {
    const app = createTestApp({ findRule: vi.fn().mockResolvedValue(null) });

    const res = await request(app).get('/alert-rules/nonexistent');

    expect(res.status).toBe(404);
  });

  it('PUT /alert-rules/:id should update and return rule', async () => {
    const app = createTestApp();

    const res = await request(app)
      .put('/alert-rules/rule-1')
      .send({ enabled: false });

    expect(res.status).toBe(200);
    expect(res.body.data).toBeDefined();
  });

  it('DELETE /alert-rules/:id should return 204', async () => {
    const app = createTestApp();

    const res = await request(app).delete('/alert-rules/rule-1');

    expect(res.status).toBe(204);
  });

  it('DELETE /alert-rules/:id should return 404 when not found', async () => {
    const app = createTestApp({ deleteRule: vi.fn().mockResolvedValue(false) });

    const res = await request(app).delete('/alert-rules/nonexistent');

    expect(res.status).toBe(404);
  });
});
