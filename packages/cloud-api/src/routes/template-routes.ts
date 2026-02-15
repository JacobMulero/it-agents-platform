import { Router, type Router as RouterType, type Request, type Response } from 'express';
import {
  createTemplate,
  getTemplate,
  listTemplates,
  updateTemplate,
  deleteTemplate,
  executeTemplate,
} from '../services/prompt-template-service.js';
import type { PromptTemplateServiceDeps, ExecuteTemplateServiceDeps } from '../services/prompt-template-service.js';

const VALID_MODES = ['prompt', 'strict'] as const;

const ERROR_STATUS_MAP: Record<string, number> = {
  NOT_FOUND: 404,
  DUPLICATE_NAME: 409,
  SYSTEM_TEMPLATE: 403,
  INVALID_TEMPLATE: 400,
  PROMPT_INJECTION: 400,
  INVALID_PARAMETERS: 400,
};

interface CreateTemplateBody {
  name?: string;
  description?: string;
  prompt?: string;
  mode?: string;
  parameters?: unknown[];
  timeout_seconds?: number;
  category?: string;
}

function validateCreateBody(body: CreateTemplateBody): string | null {
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return 'name is required and must be a non-empty string';
  }
  if (body.name.length > 100) {
    return 'name must not exceed 100 characters';
  }
  if (!body.prompt || typeof body.prompt !== 'string' || body.prompt.trim().length === 0) {
    return 'prompt is required and must be a non-empty string';
  }
  if (body.mode !== undefined && !VALID_MODES.includes(body.mode as typeof VALID_MODES[number])) {
    return `mode must be one of: ${VALID_MODES.join(', ')}`;
  }
  if (body.timeout_seconds !== undefined) {
    if (typeof body.timeout_seconds !== 'number' || body.timeout_seconds < 1 || body.timeout_seconds > 3600) {
      return 'timeout_seconds must be between 1 and 3600';
    }
  }
  return null;
}

export function createTemplatesRouter(serviceDeps: PromptTemplateServiceDeps): RouterType {
  const router: RouterType = Router();

  // POST /templates - create template
  router.post('/templates', async (req: Request, res: Response) => {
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
      const result = await createTemplate(serviceDeps, {
        tenantId,
        name: req.body.name,
        description: req.body.description,
        prompt: req.body.prompt,
        mode: req.body.mode,
        parameters: req.body.parameters,
        timeoutSeconds: req.body.timeout_seconds,
        category: req.body.category,
      });

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(201).json({ data: result.template });
    } catch (error) {
      console.error('[templates] Error creating template:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create template' } });
    }
  });

  // GET /templates - list templates
  router.get('/templates', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const category = req.query.category as string | undefined;
    const mode = req.query.mode as string | undefined;

    try {
      const { rows, total } = await listTemplates(serviceDeps, {
        tenantId,
        category,
        mode,
        limit,
        offset,
      });

      res.json({ data: rows, meta: { total, limit, offset } });
    } catch (error) {
      console.error('[templates] Error listing templates:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list templates' } });
    }
  });

  // GET /templates/:id - get template
  router.get('/templates/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const template = await getTemplate(serviceDeps, req.params.id as string);
      if (!template) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Template not found' } });
        return;
      }
      res.json({ data: template });
    } catch (error) {
      console.error('[templates] Error getting template:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get template' } });
    }
  });

  // PUT /templates/:id - update template
  router.put('/templates/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await updateTemplate(serviceDeps, req.params.id as string, req.body);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.json({ data: result.template });
    } catch (error) {
      console.error('[templates] Error updating template:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update template' } });
    }
  });

  // DELETE /templates/:id - delete template
  router.delete('/templates/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await deleteTemplate(serviceDeps, req.params.id as string);

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      res.status(204).send();
    } catch (error) {
      console.error('[templates] Error deleting template:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete template' } });
    }
  });

  // POST /templates/:id/execute - execute template
  router.post('/templates/:id/execute', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const { agent_id, agent_ids, parameters } = req.body;

    if (!agent_id && (!Array.isArray(agent_ids) || agent_ids.length === 0)) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'agent_id or agent_ids is required' } });
      return;
    }

    try {
      const executeDeps: ExecuteTemplateServiceDeps = {
        ...serviceDeps,
        publishToServiceBus: (serviceDeps as ExecuteTemplateServiceDeps).publishToServiceBus
          ?? (async () => {}),
      };

      const result = await executeTemplate(executeDeps, {
        templateId: req.params.id as string,
        tenantId,
        agentId: agent_id,
        agentIds: agent_ids,
        parameters: parameters ?? {},
      });

      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }

      if (result.commandIds) {
        res.status(201).json({ data: { command_ids: result.commandIds } });
      } else {
        res.status(201).json({ data: { command_id: result.commandId } });
      }
    } catch (error) {
      console.error('[templates] Error executing template:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to execute template' } });
    }
  });

  return router;
}
