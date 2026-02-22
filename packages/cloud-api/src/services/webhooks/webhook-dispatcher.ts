import type pg from 'pg';
import { createHmac } from 'node:crypto';
import type { WebhookPayload, WebhookEventType } from '@it-agents/shared';
import {
  findWebhookById,
  insertWebhookDelivery,
  listWebhooksForEvent,
  type WebhookRow,
  type WebhookDeliveryRow,
} from '../../repositories/webhook-repository.js';

export interface WebhookDispatcherDeps {
  pool: pg.Pool;
  logger: { info?: Function; warn?: Function; error: Function };
  fetchFn?: FetchFn;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
  timeoutMs?: number;
  maxRetries?: number;
  backoffScheduleMs?: number[];
}

type FetchResponse = { ok: boolean; status: number; text: () => Promise<string> };
type FetchFn = (input: string, init?: RequestInit) => Promise<FetchResponse>;
const DEFAULT_BACKOFF_MS = [1000, 4000, 16000];

function truncate(value: string, max = 1000): string {
  if (value.length <= max) return value;
  return value.slice(0, max);
}

function severityRank(severity: unknown): number | null {
  if (typeof severity === 'number') return severity;
  if (severity === 'info') return 1;
  if (severity === 'warning') return 2;
  if (severity === 'critical') return 3;
  return null;
}

async function fetchWithTimeout(
  fetchFn: FetchFn,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<FetchResponse> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

export function createWebhookDispatcher(deps: WebhookDispatcherDeps) {
  const fetchFn = deps.fetchFn ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const now = deps.now ?? (() => new Date());
  const timeoutMs = deps.timeoutMs ?? 10000;
  const maxRetries = deps.maxRetries ?? 3;
  const backoffScheduleMs = deps.backoffScheduleMs ?? DEFAULT_BACKOFF_MS;
  const maxAttempts = Math.max(1, 1 + maxRetries);

  async function dispatchWebhook(
    tenantId: string,
    webhook: WebhookRow,
    payload: WebhookPayload,
  ): Promise<WebhookDeliveryRow> {
    const body = JSON.stringify(payload);
    const signature = createHmac('sha256', webhook.secret).update(body).digest('hex');

    const customHeaders = webhook.headers ?? {};
    const headers: Record<string, string> = {
      ...customHeaders,
      'Content-Type': 'application/json',
      'X-Webhook-Signature': signature,
    };

    let attempt = 0;
    let lastStatus: number | null = null;
    let lastResponseBody: string | null = null;
    let lastResponseTime: number | null = null;
    let success = false;

    while (attempt < maxAttempts) {
      if (attempt > 0) {
        const backoffMs = backoffScheduleMs[Math.min(attempt - 1, backoffScheduleMs.length - 1)] ?? 0;
        if (backoffMs > 0) await sleep(backoffMs);
      }

      const started = Date.now();
      try {
        const response = await fetchWithTimeout(
          fetchFn,
          webhook.url,
          { method: 'POST', headers, body },
          timeoutMs,
        );
        const text = await response.text().catch(() => '');
        lastStatus = response.status;
        lastResponseBody = truncate(text);
        lastResponseTime = Date.now() - started;
        if (response.ok) {
          success = true;
          break;
        }
      } catch (error) {
        deps.logger?.warn?.('[webhooks] dispatch error', error);
        lastStatus = null;
        lastResponseBody = truncate(error instanceof Error ? error.message : 'unknown error');
        lastResponseTime = Date.now() - started;
      }

      attempt += 1;
    }

    return insertWebhookDelivery(deps.pool, tenantId, {
      webhook_id: webhook.id,
      event_type: payload.event_type,
      status_code: lastStatus,
      response_time_ms: lastResponseTime,
      success,
      request_payload: payload,
      response_body: lastResponseBody,
    });
  }

  async function dispatchTestWebhook(
    tenantId: string,
    webhookId: string,
  ): Promise<{ status: 'sent' | 'failed'; delivery?: WebhookDeliveryRow; error?: string }> {
    const webhook = await findWebhookById(deps.pool, tenantId, webhookId);
    if (!webhook) {
      return { status: 'failed', error: 'NOT_FOUND' };
    }

    const payload: WebhookPayload = {
      event_type: 'webhook.test',
      timestamp: now().toISOString(),
      tenant_id: tenantId,
      data: {
        webhook_id: webhookId,
        message: 'Test event',
      },
    };

    const delivery = await dispatchWebhook(tenantId, webhook, payload);
    return { status: delivery.success ? 'sent' : 'failed', delivery };
  }

  async function dispatchWebhookEvent(
    tenantId: string,
    eventType: WebhookEventType,
    data: Record<string, unknown>,
  ): Promise<void> {
    const payload: WebhookPayload = {
      event_type: eventType,
      timestamp: now().toISOString(),
      tenant_id: tenantId,
      data,
    };

    const webhooks = await listWebhooksForEvent(deps.pool, tenantId, eventType);
    const tasks = webhooks
      .filter((hook) => {
        if (hook.filter_agent_id && data.agent_id && hook.filter_agent_id !== data.agent_id) return false;
        if (hook.filter_agent_id && !data.agent_id) return false;
        if (hook.filter_severity !== null && hook.filter_severity !== undefined) {
          const eventSeverity = severityRank(data.severity);
          if (eventSeverity === null) return false;
          if (eventSeverity < hook.filter_severity) return false;
        }
        return true;
      })
      .map((hook) => dispatchWebhook(tenantId, hook, payload));

    await Promise.all(tasks);
  }

  return { dispatchTestWebhook, dispatchWebhookEvent };
}
