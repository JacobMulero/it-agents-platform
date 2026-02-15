import { Router, type Router as RouterType, type Request, type Response } from 'express';
import {
  createTask,
  getTask,
  listTasks,
  updateTask,
  deleteTask,
  pauseTask,
  resumeTask,
  listExecutions,
} from '../services/scheduled-task-service.js';
import type { ScheduledTaskServiceDeps } from '../services/scheduled-task-service.js';

const VALID_SCHEDULE_TYPES = ['at', 'every', 'cron'] as const;
const VALID_MODES = ['analysis', 'action', 'maintenance'] as const;
const VALID_MODELS = ['fast', 'standard', 'deep'] as const;

const ERROR_STATUS_MAP: Record<string, number> = {
  AGENT_NOT_FOUND: 404,
  NOT_FOUND: 404,
  TASK_LIMIT_REACHED: 429,
  INVALID_SCHEDULE: 400,
};

interface CreateTaskBody {
  name?: string;
  prompt?: string;
  schedule_type?: string;
  schedule_value?: string;
  timeout_seconds?: number;
  mode?: string;
  model?: string;
  max_retries?: number;
  backoff_base_seconds?: number;
  backoff_cap_seconds?: number;
}

function validateCreateBody(body: CreateTaskBody): string | null {
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return 'name is required and must be a non-empty string';
  }
  if (body.name.length > 100) {
    return 'name must not exceed 100 characters';
  }
  if (!body.prompt || typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
    return 'prompt is required and must be a non-empty string';
  }
  if (body.prompt.length > 4096) {
    return 'prompt must not exceed 4096 characters';
  }
  if (!body.schedule_type || !VALID_SCHEDULE_TYPES.includes(body.schedule_type as typeof VALID_SCHEDULE_TYPES[number])) {
    return `schedule_type must be one of: ${VALID_SCHEDULE_TYPES.join(', ')}`;
  }
  if (!body.schedule_value || typeof body.schedule_value !== 'string' || body.schedule_value.trim().length === 0) {
    return 'schedule_value is required';
  }
  if (body.timeout_seconds !== undefined) {
    if (typeof body.timeout_seconds !== 'number' || body.timeout_seconds < 1 || body.timeout_seconds > 3600) {
      return 'timeout_seconds must be between 1 and 3600';
    }
  }
  if (body.mode !== undefined && !VALID_MODES.includes(body.mode as typeof VALID_MODES[number])) {
    return `mode must be one of: ${VALID_MODES.join(', ')}`;
  }
  if (body.model !== undefined && !VALID_MODELS.includes(body.model as typeof VALID_MODELS[number])) {
    return `model must be one of: ${VALID_MODELS.join(', ')}`;
  }
  if (body.max_retries !== undefined) {
    if (typeof body.max_retries !== 'number' || body.max_retries < 0 || body.max_retries > 10) {
      return 'max_retries must be between 0 and 10';
    }
  }
  if (body.backoff_base_seconds !== undefined) {
    if (typeof body.backoff_base_seconds !== 'number' || body.backoff_base_seconds < 10 || body.backoff_base_seconds > 3600) {
      return 'backoff_base_seconds must be between 10 and 3600';
    }
  }
  if (body.backoff_cap_seconds !== undefined) {
    if (typeof body.backoff_cap_seconds !== 'number' || body.backoff_cap_seconds < 60 || body.backoff_cap_seconds > 86400) {
      return 'backoff_cap_seconds must be between 60 and 86400';
    }
  }
  return null;
}

export function createTasksRouter(serviceDeps: ScheduledTaskServiceDeps): RouterType {
  const router: RouterType = Router();

  // POST /agents/:id/tasks - create scheduled task
  router.post('/agents/:id/tasks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validationError = validateCreateBody(req.body);
    if (validationError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validationError } });
      return;
    }

    try {
      const result = await createTask(serviceDeps, {
        agentId: req.params.id as string,
        tenantId,
        name: req.body.name,
        prompt: req.body.prompt,
        scheduleType: req.body.schedule_type,
        scheduleValue: req.body.schedule_value,
        timeoutSeconds: req.body.timeout_seconds,
        mode: req.body.mode,
        model: req.body.model,
        maxRetries: req.body.max_retries,
        backoffBaseSeconds: req.body.backoff_base_seconds,
        backoffCapSeconds: req.body.backoff_cap_seconds,
      });

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(201).json({ data: result.task });
    } catch (error) {
      console.error('[tasks] Error creating task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create task' } });
    }
  });

  // GET /agents/:id/tasks - list tasks for agent
  router.get('/agents/:id/tasks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const enabled = req.query.enabled !== undefined ? req.query.enabled === 'true' : undefined;
    const scheduleType = req.query.schedule_type as string | undefined;

    try {
      const { rows, total } = await listTasks(serviceDeps, {
        agentId: req.params.id as string,
        enabled,
        scheduleType,
        limit,
        offset,
      });

      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[tasks] Error listing tasks:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list tasks' } });
    }
  });

  // GET /agents/:id/tasks/:taskId - get task details
  router.get('/agents/:id/tasks/:taskId', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const task = await getTask(serviceDeps, req.params.taskId as string);
      if (!task) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Task not found' } });
        return;
      }
      res.json({ data: task });
    } catch (error) {
      console.error('[tasks] Error getting task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get task' } });
    }
  });

  // PUT /agents/:id/tasks/:taskId - update task
  router.put('/agents/:id/tasks/:taskId', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await updateTask(serviceDeps, req.params.taskId as string, req.body);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.json({ data: result.task });
    } catch (error) {
      console.error('[tasks] Error updating task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update task' } });
    }
  });

  // DELETE /agents/:id/tasks/:taskId - soft delete task
  router.delete('/agents/:id/tasks/:taskId', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await deleteTask(serviceDeps, req.params.taskId as string);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(204).send();
    } catch (error) {
      console.error('[tasks] Error deleting task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete task' } });
    }
  });

  // POST /agents/:id/tasks/:taskId/pause - pause task
  router.post('/agents/:id/tasks/:taskId/pause', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await pauseTask(serviceDeps, req.params.taskId as string);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.json({ data: result.task });
    } catch (error) {
      console.error('[tasks] Error pausing task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to pause task' } });
    }
  });

  // POST /agents/:id/tasks/:taskId/resume - resume task
  router.post('/agents/:id/tasks/:taskId/resume', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await resumeTask(serviceDeps, req.params.taskId as string);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.json({ data: result.task });
    } catch (error) {
      console.error('[tasks] Error resuming task:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to resume task' } });
    }
  });

  // GET /agents/:id/tasks/:taskId/executions - task execution history
  router.get('/agents/:id/tasks/:taskId/executions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

    try {
      const { rows, total } = await listExecutions(serviceDeps, {
        taskId: req.params.taskId as string,
        limit,
        offset,
      });

      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[tasks] Error listing executions:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list executions' } });
    }
  });

  return router;
}
