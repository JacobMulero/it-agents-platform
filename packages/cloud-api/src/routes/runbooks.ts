import { Router, type Router as RouterType, type Request, type Response } from 'express';
import {
  createRunbook,
  getRunbook,
  listRunbooks,
  updateRunbook,
  deleteRunbook,
  executeRunbook,
  listRunbookExecutions,
} from '../services/runbooks/runbook-service.js';
import type { RunbookServiceDeps } from '../services/runbooks/runbook-service.js';
import { checkPromptInjection } from '../utils/prompt-injection-guard.js';
import type { RunbookExecutionStatus } from '@it-agents/shared';

const MIN_TIMEOUT = 10;
const MAX_TIMEOUT = 3600;

const ERROR_STATUS_MAP: Record<string, number> = {
  NOT_FOUND: 404,
  AGENT_NOT_FOUND: 404,
  AGENT_BUSY: 409,
  VALIDATION_ERROR: 400,
};

interface RunbookBody {
  name?: string;
  description?: string;
  steps?: Array<{
    order?: number;
    name?: string;
    prompt?: string;
    success_condition?: string;
    on_failure?: string;
    max_retries?: number;
    timeout_seconds?: number;
    requires_approval?: boolean;
    condition?: { type?: string; value?: string };
  }>;
  enabled?: boolean;
}

function validateRunbookBody(body: RunbookBody): string | null {
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return 'name is required and must be a non-empty string';
  }
  if (!Array.isArray(body.steps) || body.steps.length === 0) {
    return 'steps must contain at least one step';
  }
  for (const step of body.steps) {
    if (!step.prompt || typeof step.prompt !== 'string' || step.prompt.trim().length === 0) {
      return 'each step must have a non-empty prompt';
    }
    const injectionCheck = checkPromptInjection(step.prompt, { maxLength: 4096 });
    if (injectionCheck) {
      return injectionCheck;
    }
    if (step.timeout_seconds !== undefined) {
      if (typeof step.timeout_seconds !== 'number' || step.timeout_seconds < MIN_TIMEOUT || step.timeout_seconds > MAX_TIMEOUT) {
        return `timeout_seconds must be between ${MIN_TIMEOUT} and ${MAX_TIMEOUT}`;
      }
    }
  }
  return null;
}

export function createRunbooksRouter(serviceDeps: RunbookServiceDeps): RouterType {
  const router: RouterType = Router();

  // POST /runbooks - create runbook
  router.post('/runbooks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const validationError = validateRunbookBody(req.body);
    if (validationError) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: validationError } });
      return;
    }

    try {
      const result = await createRunbook(serviceDeps, {
        tenantId,
        name: req.body.name,
        description: req.body.description,
        steps: req.body.steps,
        enabled: req.body.enabled,
      });

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(201).json({ data: result.runbook });
    } catch (error) {
      console.error('[runbooks] Error creating runbook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create runbook' } });
    }
  });

  // GET /runbooks - list runbooks
  router.get('/runbooks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const enabled = req.query.enabled !== undefined ? req.query.enabled === 'true' : undefined;

    try {
      const { rows, total } = await listRunbooks(serviceDeps, tenantId, { enabled, limit, offset });
      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[runbooks] Error listing runbooks:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list runbooks' } });
    }
  });

  // GET /runbooks/:id - runbook details
  router.get('/runbooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const runbook = await getRunbook(serviceDeps, req.params.id as string, tenantId);
      if (!runbook) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Runbook not found' } });
        return;
      }
      res.json({ data: runbook });
    } catch (error) {
      console.error('[runbooks] Error getting runbook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get runbook' } });
    }
  });

  // PUT /runbooks/:id - update runbook
  router.put('/runbooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    // Validate prompt injection in updated steps if provided
    if (Array.isArray(req.body.steps)) {
      for (const step of req.body.steps) {
        if (step.prompt && typeof step.prompt === 'string') {
          const injectionCheck = checkPromptInjection(step.prompt, { maxLength: 4096 });
          if (injectionCheck) {
            res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: injectionCheck } });
            return;
          }
        }
      }
    }

    try {
      const result = await updateRunbook(serviceDeps, req.params.id as string, tenantId, req.body);
      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }
      res.json({ data: result.runbook });
    } catch (error) {
      console.error('[runbooks] Error updating runbook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update runbook' } });
    }
  });

  // DELETE /runbooks/:id - delete runbook
  router.delete('/runbooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await deleteRunbook(serviceDeps, req.params.id as string, tenantId);
      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }
      res.status(204).send();
    } catch (error) {
      console.error('[runbooks] Error deleting runbook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete runbook' } });
    }
  });

  // POST /runbooks/:id/execute - execute runbook
  router.post('/runbooks/:id/execute', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const { agent_id } = req.body;
    if (!agent_id) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'agent_id is required' } });
      return;
    }

    try {
      const result = await executeRunbook(serviceDeps, {
        tenantId,
        runbookId: req.params.id as string,
        agentId: agent_id,
      });

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(201).json({ data: result.execution });
    } catch (error) {
      console.error('[runbooks] Error executing runbook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to execute runbook' } });
    }
  });

  // GET /runbooks/:id/executions - execution history
  router.get('/runbooks/:id/executions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const status = req.query.status as string | undefined;
    const agentId = req.query.agent_id as string | undefined;
    const startedAfter = req.query.started_after as string | undefined;
    const startedBefore = req.query.started_before as string | undefined;

    try {
      const { rows, total } = await listRunbookExecutions(serviceDeps, tenantId, req.params.id as string, {
        status: status as RunbookExecutionStatus | undefined,
        agent_id: agentId,
        started_after: startedAfter,
        started_before: startedBefore,
        limit,
        offset,
      });

      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[runbooks] Error listing executions:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list executions' } });
    }
  });

  return router;
}
