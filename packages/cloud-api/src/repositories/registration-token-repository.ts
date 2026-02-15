import type pg from 'pg';
import type { RegistrationTokenRow } from '../services/registration/registration-validator.js';

export async function findTokenByHash(
  client: pg.PoolClient,
  tokenHash: string,
): Promise<RegistrationTokenRow | null> {
  const { rows } = await client.query<RegistrationTokenRow>(
    'SELECT id, tenant_id, token_hash, type, max_uses, use_count, expires_at, revoked FROM registration_tokens WHERE token_hash = $1',
    [tokenHash],
  );
  return rows[0] ?? null;
}

export async function incrementTokenUseCount(
  client: pg.PoolClient,
  tokenId: string,
): Promise<void> {
  await client.query(
    'UPDATE registration_tokens SET use_count = use_count + 1 WHERE id = $1',
    [tokenId],
  );
}

