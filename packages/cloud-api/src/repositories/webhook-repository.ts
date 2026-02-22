import type pg from 'pg';
import { withTenantContext } from '../db/tenant-context.js';

export interface WebhookRow {
  id: string;
  tenant_id: string;
  url: string;
  secret: string;
  events: string[];
  enabled: boolean;
  description: string | null;
  headers: Record<string, string> | null;
  filter_agent_id: string | null;
  filter_severity: number | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryRow {
  id: string;
  tenant_id: string;
  webhook_id: string;
  event_type: string;
  status_code: number | null;
  response_time_ms: number | null;
  success: boolean;
  request_payload: Record<string, unknown>;
  response_body: string | null;
  created_at: string;
}

export interface CreateWebhookInput {
  url: string;
  secret: string;
  events: string[];
  enabled?: boolean;
  description?: string | null;
  headers?: Record<string, string> | null;
  agent_id?: string | null;
  severity?: number | null;
}

export async function countWebhooks(pool: pg.Pool, tenantId: string): Promise<number> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM webhooks WHERE tenant_id = $1',
      [tenantId],
    );
    return rows[0]?.total ?? 0;
  });
}

export async function createWebhook(
  pool: pg.Pool,
  tenantId: string,
  input: CreateWebhookInput,
): Promise<WebhookRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<WebhookRow>(
      `INSERT INTO webhooks
        (tenant_id, url, secret, events, enabled, description, headers, filter_agent_id, filter_severity)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        tenantId,
        input.url,
        input.secret,
        input.events,
        input.enabled ?? true,
        input.description ?? null,
        input.headers ? JSON.stringify(input.headers) : null,
        input.agent_id ?? null,
        input.severity ?? null,
      ],
    );
    return rows[0];
  });
}

export async function findWebhookById(
  pool: pg.Pool,
  tenantId: string,
  webhookId: string,
): Promise<WebhookRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<WebhookRow>(
      'SELECT * FROM webhooks WHERE id = $1',
      [webhookId],
    );
    return rows[0] ?? null;
  });
}

export async function listWebhooks(
  pool: pg.Pool,
  tenantId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: WebhookRow[]; total: number }>{
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = Math.min(opts.limit ?? 20, 100);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM webhooks WHERE tenant_id = $1',
      [tenantId],
    );

    const dataResult = await client.query<WebhookRow>(
      `SELECT * FROM webhooks WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT $2 OFFSET $3`,
      [tenantId, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0 };
  });
}

export async function listWebhooksForEvent(
  pool: pg.Pool,
  tenantId: string,
  eventType: string,
): Promise<WebhookRow[]> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<WebhookRow>(
      `SELECT * FROM webhooks
       WHERE tenant_id = $1
         AND enabled = true
         AND $2 = ANY(events)`,
      [tenantId, eventType],
    );
    return rows;
  });
}

export async function updateWebhook(
  pool: pg.Pool,
  tenantId: string,
  webhookId: string,
  input: Partial<CreateWebhookInput>,
): Promise<WebhookRow | null> {
  return withTenantContext(pool, tenantId, async (client) => {
    const fields: string[] = [];
    const params: unknown[] = [];
    let idx = 1;

    if (input.url !== undefined) { fields.push(`url = $${idx++}`); params.push(input.url); }
    if (input.secret !== undefined) { fields.push(`secret = $${idx++}`); params.push(input.secret); }
    if (input.events !== undefined) { fields.push(`events = $${idx++}`); params.push(input.events); }
    if (input.enabled !== undefined) { fields.push(`enabled = $${idx++}`); params.push(input.enabled); }
    if ('description' in input) { fields.push(`description = $${idx++}`); params.push(input.description ?? null); }
    if ('headers' in input) {
      fields.push(`headers = $${idx++}`);
      params.push(input.headers ? JSON.stringify(input.headers) : null);
    }
    if ('agent_id' in input) { fields.push(`filter_agent_id = $${idx++}`); params.push(input.agent_id ?? null); }
    if ('severity' in input) { fields.push(`filter_severity = $${idx++}`); params.push(input.severity ?? null); }

    if (fields.length === 0) return findWebhookById(pool, tenantId, webhookId);

    fields.push('updated_at = NOW()');
    params.push(webhookId);

    const { rows } = await client.query<WebhookRow>(
      `UPDATE webhooks SET ${fields.join(', ')} WHERE id = $${idx} RETURNING *`,
      params,
    );
    return rows[0] ?? null;
  });
}

export async function deleteWebhook(
  pool: pg.Pool,
  tenantId: string,
  webhookId: string,
): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rowCount } = await client.query(
      'DELETE FROM webhooks WHERE id = $1',
      [webhookId],
    );
    return (rowCount ?? 0) > 0;
  });
}

export async function insertWebhookDelivery(
  pool: pg.Pool,
  tenantId: string,
  input: {
    webhook_id: string;
    event_type: string;
    status_code: number | null;
    response_time_ms: number | null;
    success: boolean;
    request_payload: unknown;
    response_body?: string | null;
  },
): Promise<WebhookDeliveryRow> {
  return withTenantContext(pool, tenantId, async (client) => {
    const { rows } = await client.query<WebhookDeliveryRow>(
      `INSERT INTO webhook_deliveries
        (tenant_id, webhook_id, event_type, status_code, response_time_ms, success, request_payload, response_body)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        tenantId,
        input.webhook_id,
        input.event_type,
        input.status_code,
        input.response_time_ms,
        input.success,
        JSON.stringify(input.request_payload),
        input.response_body ?? null,
      ],
    );
    return rows[0];
  });
}

export async function listWebhookDeliveries(
  pool: pg.Pool,
  tenantId: string,
  webhookId: string,
  opts: { limit?: number; offset?: number } = {},
): Promise<{ rows: WebhookDeliveryRow[]; total: number }>{
  return withTenantContext(pool, tenantId, async (client) => {
    const limit = Math.min(opts.limit ?? 20, 200);
    const offset = Math.max(opts.offset ?? 0, 0);

    const countResult = await client.query<{ total: number }>(
      'SELECT COUNT(*)::int AS total FROM webhook_deliveries WHERE webhook_id = $1',
      [webhookId],
    );

    const dataResult = await client.query<WebhookDeliveryRow>(
      `SELECT * FROM webhook_deliveries
       WHERE webhook_id = $1
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
      [webhookId, limit, offset],
    );

    return { rows: dataResult.rows, total: countResult.rows[0]?.total ?? 0 };
  });
}
