import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import type { NotificationPreferences, NotificationPreferencesUpdate, NotificationLogEntry, PushSubscriptionPayload } from '@it-agents/shared';

export interface NotificationsRouterDeps {
  getPreferences: (tenantId: string, userId: string) => Promise<NotificationPreferences>;
  updatePreferences: (tenantId: string, userId: string, updates: NotificationPreferencesUpdate) => Promise<NotificationPreferences>;
  sendTestEmail: (tenantId: string, userId: string) => Promise<{ status: string } | { status: string; log?: NotificationLogEntry }>;
  listLogs: (tenantId: string, filters: { status?: NotificationLogEntry['status']; limit?: number; offset?: number }) => Promise<{ rows: NotificationLogEntry[]; total: number; limit: number; offset: number }>;
  unsubscribe: (tenantId: string, token: string) => Promise<{ preference_key: string } | null>;
  getPushPublicKey: () => Promise<string>;
  registerPushSubscription: (tenantId: string, userId: string, subscription: PushSubscriptionPayload) => Promise<unknown>;
  listPushSubscriptions: (tenantId: string, userId: string) => Promise<unknown[]>;
  removePushSubscription: (tenantId: string, userId: string, endpoint: string) => Promise<void>;
  sendTestPush: (tenantId: string, userId: string) => Promise<{ status: string }>;
}

const preferencesSchema = z.object({
  alert_critical: z.boolean().optional(),
  alert_warning: z.boolean().optional(),
  approval_pending: z.boolean().optional(),
  agent_offline: z.boolean().optional(),
  diagnostic_completed: z.boolean().optional(),
  self_healing_executed: z.boolean().optional(),
  push_enabled: z.boolean().optional(),
  digest_enabled: z.boolean().optional(),
  digest_frequency: z.enum(['daily', 'weekly']).optional(),
});

const pushSubscriptionSchema = z.object({
  endpoint: z.string().min(1),
  expirationTime: z.number().nullable().optional(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
});

function parseNumber(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const parsed = Number(value);
  if (Number.isNaN(parsed)) return undefined;
  return parsed;
}

export function createNotificationsRouter(deps: NotificationsRouterDeps): Router {
  const router = Router();

  router.get('/users/me/notification-preferences', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    try {
      const prefs = await deps.getPreferences(tenantId, userId);
      res.json({ data: prefs });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to load preferences' } });
    }
  });

  router.put('/users/me/notification-preferences', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    const parsed = preferencesSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid preferences payload' } });
      return;
    }

    try {
      const prefs = await deps.updatePreferences(tenantId, userId, parsed.data);
      res.json({ data: prefs });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to update preferences' } });
    }
  });

  router.post('/notifications/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    try {
      const result = await deps.sendTestEmail(tenantId, userId);
      res.json({ data: { status: result.status } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to send test email' } });
    }
  });

  router.get('/notifications/log', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    if (!tenantId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant' } });
      return;
    }

    const status = req.query.status as NotificationLogEntry['status'] | undefined;
    const limit = parseNumber(req.query.limit as string | undefined);
    const offset = parseNumber(req.query.offset as string | undefined);

    try {
      const result = await deps.listLogs(tenantId, { status, limit, offset });
      res.json({ data: result.rows, meta: { total: result.total, limit: result.limit, offset: result.offset } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list notification logs' } });
    }
  });

  router.get('/notifications/push/public-key', async (_req: Request, res: Response) => {
    try {
      const publicKey = await deps.getPushPublicKey();
      res.json({ data: { publicKey } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to load push key' } });
    }
  });

  router.get('/users/me/push-subscriptions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    try {
      const rows = await deps.listPushSubscriptions(tenantId, userId);
      res.json({ data: rows });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to list push subscriptions' } });
    }
  });

  router.post('/users/me/push-subscriptions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    const parsed = pushSubscriptionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Invalid push subscription payload' } });
      return;
    }

    try {
      const subscription = await deps.registerPushSubscription(tenantId, userId, parsed.data);
      res.status(201).json({ data: subscription });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to register push subscription' } });
    }
  });

  router.delete('/users/me/push-subscriptions', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    const endpoint = (req.body?.endpoint as string | undefined) ?? (req.query.endpoint as string | undefined);
    if (!endpoint) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'endpoint is required' } });
      return;
    }

    try {
      await deps.removePushSubscription(tenantId, userId, endpoint);
      res.status(204).send();
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to remove push subscription' } });
    }
  });

  router.post('/notifications/push/test', async (req: Request, res: Response) => {
    const tenantId = req.tenantId;
    const userId = req.userId;
    if (!tenantId || !userId) {
      res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Missing tenant or user' } });
      return;
    }

    try {
      const result = await deps.sendTestPush(tenantId, userId);
      res.json({ data: { status: result.status } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to send push test' } });
    }
  });

  router.get('/notifications/unsubscribe', async (req: Request, res: Response) => {
    const token = req.query.token as string | undefined;
    const tenantId = req.query.tenant as string | undefined;

    if (!token || !tenantId) {
      res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'token and tenant are required' } });
      return;
    }

    try {
      const result = await deps.unsubscribe(tenantId, token);
      if (!result) {
        res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Invalid token' } });
        return;
      }
      res.json({ data: { unsubscribed: true, preference: result.preference_key } });
    } catch (error) {
      res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Failed to unsubscribe' } });
    }
  });

  return router;
}
