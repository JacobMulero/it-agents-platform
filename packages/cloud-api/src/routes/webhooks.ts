import { Router, type Router as RouterType, type Request, type Response } from 'express';
import type { WebhookConfigInput, WebhookEventType } from '@it-agents/shared';
import { createWebhookService, type WebhookServiceDeps } from '../services/webhooks/webhook-service.js';
import type { WebhookRow } from '../repositories/webhook-repository.js';

const ALLOWED_EVENTS: WebhookEventType[] = [
  'alert.fired',
  'alert.resolved',
  'incident.created',
  'incident.resolved',
  'approval.requested',
  'approval.decided',
  'agent.online',
  'agent.offline',
  'command.completed',
  'diagnostic.completed',
  'self_healing.executed',
  'runbook.completed',
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ERROR_STATUS_MAP: Record<string, number> = {
  NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  LIMIT_REACHED: 409,
};

function isPrivateIp(host: string): boolean {
  if (host === 'localhost' || host === '127.0.0.1') return true;
  const parts = host.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return false;
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 192 && b === 168) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  return false;
}

function validateHttpsUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return 'url must use https';
    if (isPrivateIp(parsed.hostname)) return 'url host is not allowed';
    return null;
  } catch {
    return 'url is invalid';
  }
}

function validateHeaders(headers: unknown): headers is Record<string, string> {
  if (!headers || typeof headers !== 'object' || Array.isArray(headers)) return false;
  return Object.values(headers).every((value) => typeof value === 'string');
}

function validateEvents(events: unknown, requireNonEmpty: boolean): string | null {
  if (!Array.isArray(events)) return 'events must be an array';
  if (requireNonEmpty && events.length === 0) return 'events must contain at least one event';
  for (const event of events) {
    if (typeof event !== 'string' || !ALLOWED_EVENTS.includes(event as WebhookEventType)) {
      return `event ${event} is not supported`;
    }
  }
  return null;
}

function parseWebhookPayload(body: Record<string, unknown>, requireAll: boolean): { payload?: WebhookConfigInput; error?: string } {
  const payload: Partial<WebhookConfigInput> = {};

  if (body.url !== undefined || requireAll) {
    if (typeof body.url !== 'string' || body.url.trim().length === 0) return { error: 'url is required' };
    const urlError = validateHttpsUrl(body.url);
    if (urlError) return { error: urlError };
    payload.url = body.url;
  }

  if (body.secret !== undefined || requireAll) {
    if (typeof body.secret !== 'string' || body.secret.trim().length === 0) return { error: 'secret is required' };
    payload.secret = body.secret;
  }

  if (body.events !== undefined || requireAll) {
    const eventError = validateEvents(body.events, requireAll);
    if (eventError) return { error: eventError };
    payload.events = body.events as WebhookEventType[];
  }

  if (body.enabled !== undefined) {
    if (typeof body.enabled !== 'boolean') return { error: 'enabled must be boolean' };
    payload.enabled = body.enabled;
  }

  if (body.description !== undefined) {
    if (body.description !== null && typeof body.description !== 'string') return { error: 'description must be string' };
    payload.description = body.description as string | null;
  }

  if (body.headers !== undefined) {
    if (!validateHeaders(body.headers)) return { error: 'headers must be an object of strings' };
    payload.headers = body.headers as Record<string, string>;
  }

  if (body.agent_id !== undefined) {
    if (body.agent_id !== null && (typeof body.agent_id !== 'string' || !UUID_REGEX.test(body.agent_id))) {
      return { error: 'agent_id must be a valid UUID' };
    }
    payload.agent_id = body.agent_id as string | null;
  }

  if (body.severity !== undefined) {
    if (body.severity !== null && (typeof body.severity !== 'number' || Number.isNaN(body.severity))) {
      return { error: 'severity must be a number' };
    }
    payload.severity = body.severity as number | null;
  }

  return { payload: payload as WebhookConfigInput };
}

export function createWebhooksRouter(serviceDeps: WebhookServiceDeps): RouterType {
  const router: RouterType = Router();
  const service = createWebhookService(serviceDeps);

  router.post('/webhooks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const parsed = parseWebhookPayload(req.body, true);
    if (parsed.error) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error } });
      return;
    }

    try {
      const result = await service.createWebhook({ tenantId, payload: parsed.payload! });
      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }
      res.status(201).json({ data: formatWebhook(result.webhook!) });
    } catch (error) {
      console.error('[webhooks] Error creating webhook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to create webhook' } });
    }
  });

  router.get('/webhooks', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

    try {
      const { rows, total } = await service.listWebhooks(tenantId, { limit, offset });
      res.json({ data: rows.map(formatWebhook), meta: { total, limit, offset } });
    } catch (error) {
      console.error('[webhooks] Error listing webhooks:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list webhooks' } });
    }
  });

  router.get('/webhooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const webhook = await service.getWebhook(tenantId, req.params.id as string);
      if (!webhook) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Webhook not found' } });
        return;
      }
      res.json({ data: formatWebhook(webhook) });
    } catch (error) {
      console.error('[webhooks] Error getting webhook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to get webhook' } });
    }
  });

  router.put('/webhooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const parsed = parseWebhookPayload(req.body, false);
    if (parsed.error) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: parsed.error } });
      return;
    }

    try {
      const result = await service.updateWebhook({ tenantId, webhookId: req.params.id as string, updates: parsed.payload ?? {} });
      if (result.error) {
        const status = ERROR_STATUS_MAP[result.error] ?? 400;
        res.status(status).json({ error: { code: result.error, message: result.message } });
        return;
      }
      res.json({ data: formatWebhook(result.webhook!) });
    } catch (error) {
      console.error('[webhooks] Error updating webhook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update webhook' } });
    }
  });

  router.delete('/webhooks/:id', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await service.deleteWebhook(tenantId, req.params.id as string);
      if (!result.ok) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Webhook not found' } });
        return;
      }
      res.status(204).send();
    } catch (error) {
      console.error('[webhooks] Error deleting webhook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to delete webhook' } });
    }
  });

  router.get('/webhooks/:id/deliveries', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);

    try {
      const result = await service.listWebhookDeliveries(tenantId, req.params.id as string, { limit, offset });
      res.json({ data: result.rows, meta: { total: result.total, limit: result.limit, offset: result.offset } });
    } catch (error) {
      console.error('[webhooks] Error listing deliveries:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list deliveries' } });
    }
  });

  router.post('/webhooks/:id/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'No tenant context' } });
      return;
    }

    try {
      const result = await service.sendTestWebhook(tenantId, req.params.id as string);
      if (result.error === 'NOT_FOUND') {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Webhook not found' } });
        return;
      }
      res.json({ data: { status: result.status } });
    } catch (error) {
      console.error('[webhooks] Error sending test webhook:', error);
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to send test webhook' } });
    }
  });

  return router;
}

function formatWebhook(webhook: WebhookRow) {
  const { filter_agent_id, filter_severity, ...rest } = webhook;
  return {
    ...rest,
    agent_id: filter_agent_id ?? null,
    severity: filter_severity ?? null,
  };
}
