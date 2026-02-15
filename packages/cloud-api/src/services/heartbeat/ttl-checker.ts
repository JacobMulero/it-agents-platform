import type pg from 'pg';
import { appEvents } from '../../events/event-emitter.js';

export interface TtlCheckerDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  ttlSeconds: number;
  checkIntervalMs: number;
}

interface ExpiredAgent {
  id: string;
  tenant_id: string;
  status: string;
}

export async function checkExpiredAgents(deps: TtlCheckerDeps): Promise<number> {
  const { pool, logger, ttlSeconds } = deps;

  const { rows: expired } = await pool.query<ExpiredAgent>(
    `SELECT id, tenant_id, status FROM agents
     WHERE status IN ('online', 'busy')
       AND last_heartbeat_at < NOW() - make_interval(secs => $1)`,
    [ttlSeconds],
  );

  if (expired.length === 0) return 0;

  for (const agent of expired) {
    await pool.query(
      `UPDATE agents SET status = 'offline', updated_at = NOW()
       WHERE id = $1 AND status IN ('online', 'busy')`,
      [agent.id],
    );

    appEvents.emit('agent_status_changed', {
      agent_id: agent.id,
      tenant_id: agent.tenant_id,
      from: agent.status,
      to: 'offline',
      timestamp: new Date().toISOString(),
    });
  }

  logger.info({ count: expired.length }, `Marked ${expired.length} agents as offline`);
  return expired.length;
}

export function startTtlChecker(deps: TtlCheckerDeps): { stop: () => void } {
  const interval = setInterval(async () => {
    try {
      await checkExpiredAgents(deps);
    } catch (error) {
      deps.logger.error({ error }, 'TTL check failed');
    }
  }, deps.checkIntervalMs);

  deps.logger.info(
    { ttlSeconds: deps.ttlSeconds, checkIntervalMs: deps.checkIntervalMs },
    'TTL checker started',
  );

  return {
    stop: () => {
      clearInterval(interval);
      deps.logger.info('TTL checker stopped');
    },
  };
}
