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
    memory_percent: number;
    disk_percent: number;
    network_bytes: number;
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

    // Persist heartbeat metrics into agent_metrics
    const metricRows = heartbeatMetricsToRows(msg, tsValidation.adjustedTimestamp);
    if (metricRows.length > 0) {
      const values: unknown[] = [];
      const placeholders: string[] = [];
      metricRows.forEach((r, i) => {
        const b = i * 9;
        placeholders.push(
          `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4}, $${b + 5}, $${b + 6}, $${b + 7}, $${b + 8}, $${b + 9})`,
        );
        values.push(r.tenant_id, r.agent_id, r.metric_name, r.metric_value, r.metric_unit, r.source, JSON.stringify(r.tags), r.anomalies, r.collected_at);
      });
      await client.query(
        `INSERT INTO agent_metrics
           (tenant_id, agent_id, metric_name, metric_value, metric_unit, source, tags, anomalies, collected_at)
         VALUES ${placeholders.join(', ')}`,
        values,
      );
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

interface MetricInsertRow {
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

function heartbeatMetricsToRows(msg: HeartbeatMessage, collectedAt: string): MetricInsertRow[] {
  const base = {
    tenant_id: msg.tenant_id,
    agent_id: msg.agent_id,
    source: 'heartbeat',
    tags: {},
    anomalies: [],
    collected_at: collectedAt,
  };

  return [
    { ...base, metric_name: 'cpu_percent', metric_value: msg.metrics.cpu_percent, metric_unit: 'percent' },
    { ...base, metric_name: 'memory_percent', metric_value: msg.metrics.memory_percent, metric_unit: 'percent' },
    { ...base, metric_name: 'disk_percent', metric_value: msg.metrics.disk_percent, metric_unit: 'percent' },
    { ...base, metric_name: 'network_bytes', metric_value: msg.metrics.network_bytes, metric_unit: 'bytes' },
    { ...base, metric_name: 'uptime_seconds', metric_value: msg.metrics.uptime_seconds, metric_unit: 'seconds' },
  ];
}
