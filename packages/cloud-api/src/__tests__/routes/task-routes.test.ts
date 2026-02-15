import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTasksRouter } from '../../routes/task-routes.js';
import type { ScheduledTaskServiceDeps } from '../../services/scheduled-task-service.js';
import type { ScheduledTaskRow, TaskExecutionRow } from '../../repositories/scheduled-task-repository.js';

const TENANT_ID = '00000000-0000-0000-0000-000000000001';
const AGENT_ID = '11000000-0000-0000-0000-000000000001';
const TASK_ID = '22000000-0000-0000-0000-000000000001';

const BASE_TASK: ScheduledTaskRow = {
  id: TASK_ID,
  agent_id: AGENT_ID,
  tenant_id: TENANT_ID,
  name: 'Disk check',
  prompt: 'Check disk usage',
  prompt_version: 1,
  schedule_type: 'every',
  schedule_value: '5 minutes',
  timeout_seconds: 300,
  mode: 'analysis',
  model: 'fast',
  max_retries: 3,
  backoff_base_seconds: 60,
  backoff_cap_seconds: 3600,
  enabled: true,
  created_at: '2026-02-15T00:00:00Z',
  updated_at: '2026-02-15T00:00:00Z',
  deleted_at: null,
};

// Mock service module
vi.mock('../../services/scheduled-task-service.js', () => ({
  createTask: vi.fn(),
  getTask: vi.fn(),
  listTasks: vi.fn(),
  updateTask: vi.fn(),
  deleteTask: vi.fn(),
  pauseTask: vi.fn(),
  resumeTask: vi.fn(),
  listExecutions: vi.fn(),
}));

import {
  createTask,
  getTask,
  listTasks,
  updateTask,
  deleteTask,
  pauseTask,
  resumeTask,
  listExecutions,
} from '../../services/scheduled-task-service.js';

function createTestApp() {
  const mockClient = { query: vi.fn(), release: vi.fn() };
  const pool = { connect: vi.fn().mockResolvedValue(mockClient) } as unknown as import('pg').Pool;
  const serviceDeps: ScheduledTaskServiceDeps = {
    pool,
    publishToServiceBus: vi.fn(async () => {}),
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  };

  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.tenantId = TENANT_ID;
    next();
  });
  app.use(createTasksRouter(serviceDeps));
  return app;
}

describe('task-routes', () => {
  let app: express.Application;

  beforeEach(() => {
    app = createTestApp();
    vi.clearAllMocks();
  });

  describe('POST /agents/:id/tasks', () => {
    it('should return 201 with task on valid request', async () => {
      (createTask as ReturnType<typeof vi.fn>).mockResolvedValue({ task: BASE_TASK });

      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Disk check',
          prompt: 'Check disk usage',
          schedule_type: 'every',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBe(TASK_ID);
    });

    it('should return 400 for missing name', async () => {
      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          prompt: 'Check disk usage',
          schedule_type: 'every',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('should return 400 for missing prompt', async () => {
      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Test',
          schedule_type: 'every',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(400);
    });

    it('should return 400 for invalid schedule_type', async () => {
      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Test',
          prompt: 'Check',
          schedule_type: 'invalid',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(400);
    });

    it('should return 429 when task limit reached', async () => {
      (createTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'TASK_LIMIT_REACHED',
        message: 'Agent has reached the maximum of 50 active tasks',
      });

      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Too many',
          prompt: 'Check something',
          schedule_type: 'every',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(429);
    });

    it('should return 404 when agent not found', async () => {
      (createTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'AGENT_NOT_FOUND',
        message: 'Agent not found',
      });

      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Test',
          prompt: 'Check',
          schedule_type: 'every',
          schedule_value: '5 minutes',
        });

      expect(res.status).toBe(404);
    });

    it('should return 400 for invalid schedule', async () => {
      (createTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'INVALID_SCHEDULE',
        message: 'Invalid cron expression',
      });

      const res = await request(app)
        .post(`/agents/${AGENT_ID}/tasks`)
        .send({
          name: 'Test',
          prompt: 'Check',
          schedule_type: 'cron',
          schedule_value: 'bad-cron',
        });

      expect(res.status).toBe(400);
    });
  });

  describe('GET /agents/:id/tasks', () => {
    it('should return paginated task list', async () => {
      (listTasks as ReturnType<typeof vi.fn>).mockResolvedValue({
        rows: [BASE_TASK],
        total: 1,
      });

      const res = await request(app).get(`/agents/${AGENT_ID}/tasks`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta.total).toBe(1);
    });

    it('should pass query params as filters', async () => {
      (listTasks as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [], total: 0 });

      await request(app).get(`/agents/${AGENT_ID}/tasks?enabled=true&schedule_type=cron&limit=10&offset=5`);

      expect(listTasks).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          agentId: AGENT_ID,
          enabled: true,
          scheduleType: 'cron',
          limit: 10,
          offset: 5,
        }),
      );
    });
  });

  describe('GET /agents/:id/tasks/:taskId', () => {
    it('should return task details', async () => {
      (getTask as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_TASK);

      const res = await request(app).get(`/agents/${AGENT_ID}/tasks/${TASK_ID}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(TASK_ID);
    });

    it('should return 404 when task not found', async () => {
      (getTask as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const res = await request(app).get(`/agents/${AGENT_ID}/tasks/nonexistent`);

      expect(res.status).toBe(404);
    });
  });

  describe('PUT /agents/:id/tasks/:taskId', () => {
    it('should return 200 on successful update', async () => {
      (updateTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        task: { ...BASE_TASK, name: 'Updated' },
      });

      const res = await request(app)
        .put(`/agents/${AGENT_ID}/tasks/${TASK_ID}`)
        .send({ name: 'Updated' });

      expect(res.status).toBe(200);
      expect(res.body.data.name).toBe('Updated');
    });

    it('should return 400 for invalid schedule in update', async () => {
      (updateTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'INVALID_SCHEDULE',
        message: 'Invalid cron expression',
      });

      const res = await request(app)
        .put(`/agents/${AGENT_ID}/tasks/${TASK_ID}`)
        .send({ schedule_type: 'cron', schedule_value: 'bad' });

      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /agents/:id/tasks/:taskId', () => {
    it('should return 204 on successful delete', async () => {
      (deleteTask as ReturnType<typeof vi.fn>).mockResolvedValue({ deleted: true });

      const res = await request(app).delete(`/agents/${AGENT_ID}/tasks/${TASK_ID}`);

      expect(res.status).toBe(204);
    });

    it('should return 404 when task not found', async () => {
      (deleteTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        error: 'NOT_FOUND',
        message: 'Task not found',
      });

      const res = await request(app).delete(`/agents/${AGENT_ID}/tasks/nonexistent`);

      expect(res.status).toBe(404);
    });
  });

  describe('POST /agents/:id/tasks/:taskId/pause', () => {
    it('should return 200 on successful pause', async () => {
      (pauseTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        task: { ...BASE_TASK, enabled: false },
      });

      const res = await request(app).post(`/agents/${AGENT_ID}/tasks/${TASK_ID}/pause`);

      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(false);
    });
  });

  describe('POST /agents/:id/tasks/:taskId/resume', () => {
    it('should return 200 on successful resume', async () => {
      (resumeTask as ReturnType<typeof vi.fn>).mockResolvedValue({
        task: { ...BASE_TASK, enabled: true },
      });

      const res = await request(app).post(`/agents/${AGENT_ID}/tasks/${TASK_ID}/resume`);

      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(true);
    });
  });

  describe('GET /agents/:id/tasks/:taskId/executions', () => {
    it('should return paginated execution history', async () => {
      const mockExec: TaskExecutionRow = {
        id: 'exec-001',
        task_id: TASK_ID,
        tenant_id: TENANT_ID,
        status: 'success',
        mode: 'analysis',
        model: 'fast',
        prompt_version: 1,
        duration_ms: 250,
        output_preview: 'All good',
        run_at: '2026-02-15T00:00:00Z',
      };
      (listExecutions as ReturnType<typeof vi.fn>).mockResolvedValue({
        rows: [mockExec],
        total: 1,
      });

      const res = await request(app).get(`/agents/${AGENT_ID}/tasks/${TASK_ID}/executions`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.meta.total).toBe(1);
    });
  });
});
