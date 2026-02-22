import type pg from 'pg';
import type { WebhookConfigInput, WebhookDeliveryLog } from '@it-agents/shared';
import {
  countWebhooks,
  createWebhook as createWebhookRepo,
  deleteWebhook as deleteWebhookRepo,
  findWebhookById,
  listWebhookDeliveries as listWebhookDeliveriesRepo,
  listWebhooks as listWebhooksRepo,
  updateWebhook as updateWebhookRepo,
  type WebhookRow,
} from '../../repositories/webhook-repository.js';
import { createWebhookDispatcher } from './webhook-dispatcher.js';

export interface WebhookServiceDeps {
  pool: pg.Pool;
  logger: { info?: Function; warn?: Function; error: Function };
  dispatcher?: ReturnType<typeof createWebhookDispatcher>;
  maxWebhooksPerTenant?: number;
}

export interface CreateWebhookInput {
  tenantId: string;
  payload: WebhookConfigInput;
}

export interface UpdateWebhookInput {
  tenantId: string;
  webhookId: string;
  updates: Partial<WebhookConfigInput>;
}

export interface WebhookServiceResult {
  webhook?: WebhookRow;
  error?: string;
  message?: string;
}

export function createWebhookService(deps: WebhookServiceDeps) {
  const dispatcher = deps.dispatcher ?? createWebhookDispatcher({ pool: deps.pool, logger: deps.logger });
  const maxWebhooks = deps.maxWebhooksPerTenant ?? Number(process.env.WEBHOOKS_MAX_PER_TENANT ?? 10);

  async function createWebhook(input: CreateWebhookInput): Promise<WebhookServiceResult> {
    const total = await countWebhooks(deps.pool, input.tenantId);
    if (total >= maxWebhooks) {
      return { error: 'LIMIT_REACHED', message: `Max ${maxWebhooks} webhooks per tenant` };
    }

    const webhook = await createWebhookRepo(deps.pool, input.tenantId, {
      url: input.payload.url,
      secret: input.payload.secret,
      events: input.payload.events,
      enabled: input.payload.enabled,
      description: input.payload.description,
      headers: input.payload.headers,
      agent_id: input.payload.agent_id,
      severity: input.payload.severity,
    });

    return { webhook };
  }

  async function listWebhooks(tenantId: string, opts: { limit?: number; offset?: number } = {}) {
    return listWebhooksRepo(deps.pool, tenantId, opts);
  }

  async function getWebhook(tenantId: string, webhookId: string): Promise<WebhookRow | null> {
    return findWebhookById(deps.pool, tenantId, webhookId);
  }

  async function updateWebhook(input: UpdateWebhookInput): Promise<WebhookServiceResult> {
    const webhook = await updateWebhookRepo(deps.pool, input.tenantId, input.webhookId, input.updates);
    if (!webhook) {
      return { error: 'NOT_FOUND', message: 'Webhook not found' };
    }
    return { webhook };
  }

  async function deleteWebhook(tenantId: string, webhookId: string): Promise<{ ok: boolean; error?: string }> {
    const ok = await deleteWebhookRepo(deps.pool, tenantId, webhookId);
    if (!ok) return { ok: false, error: 'NOT_FOUND' };
    return { ok: true };
  }

  async function listWebhookDeliveries(
    tenantId: string,
    webhookId: string,
    opts: { limit?: number; offset?: number } = {},
  ): Promise<{ rows: WebhookDeliveryLog[]; total: number; limit: number; offset: number }> {
    const limit = Math.min(opts.limit ?? 20, 200);
    const offset = Math.max(opts.offset ?? 0, 0);
    const { rows, total } = await listWebhookDeliveriesRepo(deps.pool, tenantId, webhookId, { limit, offset });
    return { rows: rows as unknown as WebhookDeliveryLog[], total, limit, offset };
  }

  async function sendTestWebhook(
    tenantId: string,
    webhookId: string,
  ): Promise<{ status: 'sent' | 'failed'; error?: string }> {
    const result = await dispatcher.dispatchTestWebhook(tenantId, webhookId);
    if (result.error) {
      return { status: 'failed', error: result.error };
    }
    return { status: result.status };
  }

  return {
    createWebhook,
    listWebhooks,
    getWebhook,
    updateWebhook,
    deleteWebhook,
    listWebhookDeliveries,
    sendTestWebhook,
  };
}
