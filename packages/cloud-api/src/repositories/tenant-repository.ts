import type pg from 'pg';

export interface TenantRow {
  id: string;
  name: string;
  max_agents: number;
}

export async function findTenantById(
  client: pg.PoolClient,
  tenantId: string,
): Promise<TenantRow | null> {
  const { rows } = await client.query<TenantRow>(
    'SELECT id, name, max_agents FROM tenants WHERE id = $1',
    [tenantId],
  );
  return rows[0] ?? null;
}
