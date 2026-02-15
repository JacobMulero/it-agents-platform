import type pg from 'pg';
import { validateTimestamp } from './heartbeat-validator.js';
import { updateHeartbeat } from '../../repositories/agent-repository.js';
import { appEvents } from '../../events/event-emitter.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface HeartbeatMessage {
  agent_id: string;
  tenant_id: string;
  timestamp: string;
  metrics: {
    cpu_percent: number;
    memory_used_mb: number;
    memory_total_mb: number;
    uptime_seconds: number;
  };
}

export interface HeartbeatProcessorDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
}

export type HeartbeatResult =
  | { success: true; statusChanged: boolean }
  | { success: false; reason: string };

export async function processHeartbeat(
  msg: HeartbeatMessage,
  deps: HeartbeatProcessorDeps,
): Promise<HeartbeatResult> {
  const { pool, logger } = deps;

  // Validate timestamp
  const tsValidation = validateTimestamp(msg.timestamp);
  if (tsValidation.warning === 'CLOCK_SKEW') {
    logger.warn({ agentId: msg.agent_id }, 'Clock skew detected, using server time');
  }
  if (tsValidation.warning === 'STALE_HEARTBEAT') {
    logger.warn({ agentId: msg.agent_id }, 'Stale heartbeat received');
  }

  // Update in tenant context
  const result = await withTenantContext(pool, msg.tenant_id, async (client) => {
    const previousStatus = await getAgentStatus(client, msg.agent_id);

    if (!previousStatus) {
      logger.warn({ agentId: msg.agent_id }, 'Heartbeat from unregistered agent');
      return { success: false as const, reason: 'AGENT_NOT_FOUND' };
    }

    const updated = await updateHeartbeat(
      client,
      msg.agent_id,
      tsValidation.adjustedTimestamp,
      msg.metrics as unknown as Record<string, unknown>,
    );

    if (!updated) {
      return { success: false as const, reason: 'UPDATE_FAILED' };
    }

    const statusChanged = previousStatus !== updated.status;
    if (statusChanged) {
      appEvents.emit('agent_status_changed', {
        agent_id: msg.agent_id,
        tenant_id: msg.tenant_id,
        from: previousStatus,
        to: updated.status,
        timestamp: new Date().toISOString(),
      });
      logger.info(
        { agentId: msg.agent_id, from: previousStatus, to: updated.status },
        'Agent status changed',
      );
    }

    return { success: true as const, statusChanged };
  });

  return result;
}

async function getAgentStatus(
  client: pg.PoolClient,
  agentId: string,
): Promise<string | null> {
  const { rows } = await client.query<{ status: string }>(
    'SELECT status FROM agents WHERE id = $1',
    [agentId],
  );
  return rows[0]?.status ?? null;
}
