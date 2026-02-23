import type pg from 'pg';
import type { NotificationPreferenceKey, PushSubscriptionPayload } from '@it-agents/shared';
import {
  getOrCreateNotificationPreferences,
  listPushSubscriptions,
  upsertPushSubscription,
  deletePushSubscription,
} from '../../repositories/notification-repository.js';

export interface PushNotificationServiceDeps {
  pool: pg.Pool;
  logger: { info?: Function; warn?: Function; error?: Function };
  vapidPublicKey?: string;
  vapidPrivateKey?: string;
  subject?: string;
  sender?: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }, payload: string) => Promise<void>;
}

function resolveVapidKeys(input: { publicKey?: string; privateKey?: string }): { publicKey: string; privateKey: string } {
  const publicKey = input.publicKey ?? process.env.CLOUD_API_PUSH_VAPID_PUBLIC_KEY ?? '';
  const privateKey = input.privateKey ?? process.env.CLOUD_API_PUSH_VAPID_PRIVATE_KEY ?? '';
  return { publicKey, privateKey };
}

export function createPushNotificationService(deps: PushNotificationServiceDeps) {
  const vapid = resolveVapidKeys({ publicKey: deps.vapidPublicKey, privateKey: deps.vapidPrivateKey });

  const sender = deps.sender ?? (async () => {
    if (!vapid.publicKey || !vapid.privateKey) {
      throw new Error('VAPID_KEYS_MISSING');
    }
    throw new Error('PUSH_SENDER_NOT_CONFIGURED');
  });

  async function getPublicKey(): Promise<string> {
    return vapid.publicKey;
  }

  async function registerSubscription(tenantId: string, userId: string, subscription: PushSubscriptionPayload) {
    return upsertPushSubscription(deps.pool, tenantId, userId, {
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
    });
  }

  async function listSubscriptions(tenantId: string, userId: string) {
    return listPushSubscriptions(deps.pool, tenantId, userId);
  }

  async function removeSubscription(tenantId: string, userId: string, endpoint: string) {
    return deletePushSubscription(deps.pool, tenantId, userId, endpoint);
  }

  async function sendPushNotification(input: {
    tenantId: string;
    userId: string;
    eventType: string;
    preferenceKey?: NotificationPreferenceKey;
    title: string;
    body: string;
    data?: Record<string, unknown>;
  }): Promise<{ status: 'sent' | 'failed' | 'skipped' }>
  {
    const prefs = await getOrCreateNotificationPreferences(deps.pool, input.tenantId, input.userId);
    if (!prefs.push_enabled) return { status: 'skipped' };
    if (input.preferenceKey && prefs[input.preferenceKey] === false) return { status: 'skipped' };

    const subscriptions = await listPushSubscriptions(deps.pool, input.tenantId, input.userId);
    if (subscriptions.length === 0) return { status: 'skipped' };

    const payload = JSON.stringify({
      title: input.title,
      body: input.body,
      eventType: input.eventType,
      data: input.data ?? {},
    });

    let successCount = 0;
    for (const sub of subscriptions) {
      try {
        await sender({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload);
        successCount += 1;
      } catch (error) {
        deps.logger?.warn?.({ error }, 'push notification failed');
      }
    }

    return successCount > 0 ? { status: 'sent' } : { status: 'failed' };
  }

  async function sendTestPush(tenantId: string, userId: string) {
    return sendPushNotification({
      tenantId,
      userId,
      eventType: 'test',
      preferenceKey: 'alert_critical',
      title: 'Notificacion push de prueba',
      body: 'Tu dispositivo puede recibir notificaciones.',
    });
  }

  return {
    getPublicKey,
    registerSubscription,
    listSubscriptions,
    removeSubscription,
    sendPushNotification,
    sendTestPush,
  };
}
