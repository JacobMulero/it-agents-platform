import pg from 'pg';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function withTenantContext<T>(
  pool: pg.Pool,
  tenantId: string,
  callback: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error(`Invalid tenant ID: ${tenantId}`);
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SET LOCAL ROLE app_user');
    // SET LOCAL does not support parameterized queries ($1).
    // tenantId is validated as UUID above to prevent SQL injection.
    await client.query(`SET LOCAL app.tenant_id = '${tenantId}'`);
    await client.query(`SET LOCAL rls.tenant_id = '${tenantId}'`);
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
