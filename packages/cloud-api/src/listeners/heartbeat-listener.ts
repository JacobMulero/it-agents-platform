import type { ServiceBusClient as AzureSBClient } from '@azure/service-bus';
import { processHeartbeat } from '../services/heartbeat/heartbeat-processor.js';
import type { HeartbeatMessage } from '../services/heartbeat/heartbeat-processor.js';
import { TOPIC_HEARTBEAT, SUB_HEARTBEAT_HANDLER } from '../infra/service-bus/constants.js';
import type pg from 'pg';

export interface HeartbeatListenerDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  rateLimiter?: {
    checkServiceBusLimit: (tenantId: string) => Promise<{ allowed: boolean }>;
    checkAgentHeartbeatLimit: (tenantId: string, agentId: string) => Promise<{ allowed: boolean }>;
  };
}

export async function handleHeartbeatMessage(
  body: HeartbeatMessage,
  deps: HeartbeatListenerDeps,
): Promise<{ processed: boolean; reason?: string }> {
  if (deps.rateLimiter) {
    const sbDecision = await deps.rateLimiter.checkServiceBusLimit(body.tenant_id);
    if (!sbDecision.allowed) {
      deps.logger.warn({ tenantId: body.tenant_id }, 'Rate limit exceeded for tenant service bus messages, dropping heartbeat');
      return { processed: false, reason: 'rate_limited' };
    }

    const agentDecision = await deps.rateLimiter.checkAgentHeartbeatLimit(body.tenant_id, body.agent_id);
    if (!agentDecision.allowed) {
      deps.logger.warn({ tenantId: body.tenant_id, agentId: body.agent_id }, 'Rate limit exceeded for agent heartbeats, dropping heartbeat');
      return { processed: false, reason: 'rate_limited' };
    }
  }

  const result = await processHeartbeat(body, { pool: deps.pool, logger: deps.logger });
  if (!result.success) {
    return { processed: false, reason: result.reason };
  }
  return { processed: true };
}

export function startHeartbeatListener(
  sbClient: AzureSBClient,
  deps: HeartbeatListenerDeps,
): { close: () => Promise<void> } {
  const receiver = sbClient.createReceiver(TOPIC_HEARTBEAT, SUB_HEARTBEAT_HANDLER);

  receiver.subscribe({
    processMessage: async (message) => {
      try {
        const body = message.body as HeartbeatMessage;
        await handleHeartbeatMessage(body, deps);
      } catch (error) {
        deps.logger.error({ error: (error as Error).message }, 'Error processing heartbeat');
      }
    },
    processError: async (args) => {
      deps.logger.error({ error: args.error.message }, 'Service Bus heartbeat receiver error');
    },
  });

  deps.logger.info('Heartbeat listener started');

  return {
    close: async () => {
      await receiver.close();
      deps.logger.info('Heartbeat listener stopped');
    },
  };
}
