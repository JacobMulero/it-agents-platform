import type pg from 'pg';

const LOCK_KEY = "hashtext('expire-approvals')";

interface ExpireApprovalsDeps {
  pool: pg.Pool;
  logger: { info: (msg: string) => void; warn: (msg: string) => void; error: (msg: string) => void };
}

export async function expireApprovals(deps: ExpireApprovalsDeps): Promise<void> {
  const { pool, logger } = deps;

  // Try to acquire advisory lock
  const lockResult = await pool.query(`SELECT pg_try_advisory_lock(${LOCK_KEY})`);
  if (!lockResult.rows[0].pg_try_advisory_lock) {
    return; // Another instance holds the lock
  }

  try {
    const result = await pool.query(
      `UPDATE approval_requests
       SET status = 'expired', decided_at = NOW(), updated_at = NOW()
       WHERE status = 'pending' AND timeout_at <= NOW()`,
    );
    logger.info(`Expired ${result.rowCount ?? 0} approval requests`);
  } finally {
    await pool.query(`SELECT pg_advisory_unlock(${LOCK_KEY})`);
  }
}

export function startExpirationJob(
  deps: ExpireApprovalsDeps & { intervalMs?: number },
): NodeJS.Timeout {
  const intervalMs = deps.intervalMs ?? 15_000;
  return setInterval(() => {
    void expireApprovals(deps).catch((err) => {
      deps.logger.error(`Expiration job error: ${err}`);
    });
  }, intervalMs);
}

export function stopExpirationJob(handle: NodeJS.Timeout): void {
  clearInterval(handle);
}
