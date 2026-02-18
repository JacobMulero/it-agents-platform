import type pg from 'pg';

export interface MetricRow {
  tenant_id: string;
  agent_id: string;
  metric_name: string;
  metric_value: number;
  metric_unit: string;
  source: string;
  tags: Record<string, string>;
  anomalies: string[];
  collected_at: string;
}

export interface MetricQueryOptions {
  agent_id: string;
  from: string;
  to?: string;
  metric_name?: string;
  limit?: number;
  offset?: number;
}

export interface MetricQueryResult {
  id: string;
  tenant_id: string;
  agent_id: string;
  metric_name: string;
  metric_value: number;
  metric_unit: string;
  source: string;
  tags: Record<string, string>;
  anomalies: string[];
  collected_at: string;
  received_at: string;
}

async function withTenantRls<T>(pool: pg.Pool, tenantId: string, fn: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query(`SET LOCAL rls.tenant_id = '${tenantId}'`);
    return await fn(client);
  } finally {
    client.release();
  }
}

export async function bulkInsertMetrics(
  pool: pg.Pool,
  tenantId: string,
  rows: MetricRow[],
): Promise<void> {
  if (rows.length === 0) return;

  await withTenantRls(pool, tenantId, async (client) => {
    const values: unknown[] = [];
    const placeholders: string[] = [];

    rows.forEach((r, i) => {
      const base = i * 9;
      placeholders.push(
        `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, $${base + 9})`,
      );
      values.push(
        r.tenant_id,
        r.agent_id,
        r.metric_name,
        r.metric_value,
        r.metric_unit,
        r.source,
        JSON.stringify(r.tags),
        r.anomalies,
        r.collected_at,
      );
    });

    await client.query(
      `INSERT INTO agent_metrics
         (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
       VALUES ${placeholders.join(', ')}`,
      values,
    );
  });
}

export async function queryMetrics(
  pool: pg.Pool,
  tenantId: string,
  opts: MetricQueryOptions,
): Promise<MetricQueryResult[]> {
  return withTenantRls(pool, tenantId, async (client) => {
    const conditions: string[] = [
      'tenant_id = $1',
      'agent_id = $2',
      'collected_at >= $3',
    ];
    const params: unknown[] = [tenantId, opts.agent_id, opts.from];
    let paramIdx = 4;

    if (opts.to) {
      conditions.push(`collected_at <= $${paramIdx++}`);
      params.push(opts.to);
    }

    if (opts.metric_name) {
      conditions.push(`metric_name = $${paramIdx++}`);
      params.push(opts.metric_name);
    }

    const limit = Math.min(opts.limit ?? 1000, 10000);
    const offset = opts.offset ?? 0;

    const { rows } = await client.query<MetricQueryResult>(
      `SELECT id::text, tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies,
              collected_at::text, received_at::text
       FROM agent_metrics
       WHERE ${conditions.join(' AND ')}
       ORDER BY collected_at ASC
       LIMIT $${paramIdx++} OFFSET $${paramIdx}`,
      [...params, limit, offset],
    );
    return rows;
  });
}
