import type pg from 'pg';

export interface CommandExpiryDeps {
  pool: pg.Pool;
  logger: { info: Function; error: Function };
  checkIntervalMs: number;
}

export async function expireCommands(deps: CommandExpiryDeps): Promise<number> {
  const { pool, logger } = deps;

  const { rowCount } = await pool.query(
    `UPDATE commands SET status = 'expired', updated_at = NOW()
     WHERE status = 'pending' AND expires_at < NOW()`,
  );

  const count = rowCount ?? 0;
  if (count > 0) {
    logger.info({ count }, `Expired ${count} pending commands`);
  }
  return count;
}

export function startCommandExpiryJob(deps: CommandExpiryDeps): { stop: () => void } {
  const interval = setInterval(async () => {
    try {
      await expireCommands(deps);
    } catch (error) {
      deps.logger.error({ error }, 'Command expiry check failed');
    }
  }, deps.checkIntervalMs);

  deps.logger.info({ checkIntervalMs: deps.checkIntervalMs }, 'Command expiry job started');

  return {
    stop: () => {
      clearInterval(interval);
      deps.logger.info('Command expiry job stopped');
    },
  };
}
