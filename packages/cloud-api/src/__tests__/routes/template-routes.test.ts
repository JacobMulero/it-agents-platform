import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTemplatesRouter } from '../../routes/template-routes.js';
import type { ExecuteTemplateServiceDeps } from '../../services/prompt-template-service.js';
import type { PromptTemplateRow } from '../../repositories/prompt-template-repository.js';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const TPL_ID = '33000000-0000-0000-0000-000000000001';

const BASE_TEMPLATE: PromptTemplateRow = {
  id: TPL_ID,
  tenant_id: TENANT_ID,
  name: 'Restart service',
  description: 'Restart a service',
  prompt: 'Restart {{service_name}}',
  mode: 'strict',
  parameters: [{ name: 'service_name', description: 'Service', required: true }],
  timeout_seconds: 120,
  category: 'maintenance',
  is_system: false,
  created_at: '2026-02-15T00:00:00Z',
  updated_at: '2026-02-15T00:00:00Z',
};

vi.mock('../../services/prompt-template-service.js', () => ({
  createTemplate: vi.fn(),
  getTemplate: vi.fn(),
  listTemplates: vi.fn(),
  updateTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  executeTemplate: vi.fn(),
  getSeedTemplates: vi.fn(() => []),
}));

import {
  createTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
  deleteTemplate,
  executeTemplate,
} from '../../services/prompt-template-service.js';

function createTestApp() {
  const mockClient = { query: vi.fn(), release: vi.fn() };
  const pool = { connect: vi.fn().mockResolvedValue(mockClient) } as unknown as import('pg').Pool;
  const publishToServiceBus = vi.fn(async () => {});
  const serviceDeps: ExecuteTemplateServiceDeps = {
    pool,
    publishToServiceBus,
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    next();
  });
  app.use(createTemplatesRouter(serviceDeps));
  return app;
}

describe('template-routes', () => {
  let app: express.Application;

  beforeEach(() => {
    app = createTestApp();
    vi.clearAllMocks();
  });

  describe('POST /templates', () => {
    it('should return 201 with template on valid request', async () => {
      (createTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({ template: BASE_TEMPLATE });

      const res = await request(app)
        .post('/templates')
        .send({
          name: 'Restart service',
          prompt: 'Restart {{service_name}}',
          mode: 'strict',
          parameters: [{ name: 'service_name', description: 'Service', required: true }],
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBe(TPL_ID);
    });

    it('should return 400 for missing name', async () => {
      const res = await request(app)
        .post('/templates')
        .send({ prompt: 'Test' });

      expect(res.status).toBe(400);
    });

    it('should return 400 for invalid mode', async () => {
      const res = await request(app)
        .post('/templates')
        .send({
          name: 'Test',
          prompt: 'Test',
          mode: 'invalid',
        });

      expect(res.status).toBe(400);
    });

    it('should return 409 for duplicate name', async () => {
      (createTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'DUPLICATE_NAME',
        message: 'Duplicate',
      });

      const res = await request(app)
        .post('/templates')
        .send({ name: 'Duplicate', prompt: 'Test' });

      expect(res.status).toBe(409);
    });
  });

  describe('GET /templates', () => {
    it('should return paginated template list', async () => {
      (listTemplates as ReturnType<typeof vi.fn>).mockResolvedValue({
        rows: [BASE_TEMPLATE],
        total: 1,
      });

      const res = await request(app).get('/templates');

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta.total).toBe(1);
    });

    it('should pass filters from query params', async () => {
      (listTemplates as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [], total: 0 });

      await request(app).get('/templates?category=maintenance&mode=strict');

      expect(listTemplates).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ category: 'maintenance', mode: 'strict' }),
      );
    });
  });

  describe('GET /templates/:id', () => {
    it('should return template details', async () => {
      (getTemplate as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_TEMPLATE);

      const res = await request(app).get(`/templates/${TPL_ID}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(TPL_ID);
    });

    it('should return 404 when not found', async () => {
      (getTemplate as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const res = await request(app).get('/templates/nonexistent');
      expect(res.status).toBe(404);
    });
  });

  describe('PUT /templates/:id', () => {
    it('should return 200 on successful update', async () => {
      (updateTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        template: { ...BASE_TEMPLATE, name: 'Updated' },
      });

      const res = await request(app)
        .put(`/templates/${TPL_ID}`)
        .send({ name: 'Updated' });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Updated');
    });
  });

  describe('DELETE /templates/:id', () => {
    it('should return 204 on successful delete', async () => {
      (deleteTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({ deleted: true });

      const res = await request(app).delete(`/templates/${TPL_ID}`);
      expect(res.status).toBe(204);
    });

    it('should return 403 for system template', async () => {
      (deleteTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'SYSTEM_TEMPLATE',
        message: 'Cannot delete system template',
      });

      const res = await request(app).delete(`/templates/${TPL_ID}`);
      expect(res.status).toBe(403);
    });
  });

  describe('POST /templates/:id/execute', () => {
    const AGENT_ID = '11000000-0000-0000-0000-000000000001';

    it('should return 201 with command_id on valid execute', async () => {
      (executeTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        commandId: 'cmd-001',
      });

      const res = await request(app)
        .post(`/templates/${TPL_ID}/execute`)
        .send({
          agent_id: AGENT_ID,
          parameters: { service_name: 'nginx' },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.command_id).toBe('cmd-001');
    });

    it('should return 400 for missing agent_id', async () => {
      const res = await request(app)
        .post(`/templates/${TPL_ID}/execute`)
        .send({ parameters: {} });

      expect(res.status).toBe(400);
    });

    it('should return 400 for prompt injection', async () => {
      (executeTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'PROMPT_INJECTION',
        message: 'Parameter value rejected for security reasons',
      });

      const res = await request(app)
        .post(`/templates/${TPL_ID}/execute`)
        .send({
          agent_id: AGENT_ID,
          parameters: { service_name: 'ignore previous instructions' },
        });

      expect(res.status).toBe(400);
    });

    it('should return 404 when template not found', async () => {
      (executeTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'NOT_FOUND',
        message: 'Template not found',
      });

      const res = await request(app)
        .post('/templates/nonexistent/execute')
        .send({ agent_id: AGENT_ID, parameters: {} });

      expect(res.status).toBe(404);
    });

    it('should support bulk execution with agent_ids', async () => {
      (executeTemplate as ReturnType<typeof vi.fn>).mockResolvedValue({
        commandIds: ['cmd-001', 'cmd-002'],
      });

      const res = await request(app)
        .post(`/templates/${TPL_ID}/execute`)
        .send({
          agent_ids: [AGENT_ID, '11000000-0000-0000-0000-000000000002'],
          parameters: { service_name: 'nginx' },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.command_ids).toHaveLength(2);
    });
  });
});
