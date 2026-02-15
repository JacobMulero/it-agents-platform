import type { ServiceBusClient as AzureSBClient } from '@azure/service-bus';
import { processHeartbeat } from '../services/heartbeat/heartbeat-processor.js';
import type { HeartbeatMessage } from '../services/heartbeat/heartbeat-processor.js';
import { TOPIC_HEARTBEAT, SUB_HEARTBEAT_HANDLER } from '../infra/service-bus/constants.js';
import type pg from 'pg';

export interface HeartbeatListenerDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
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
        await processHeartbeat(body, { pool: deps.pool, logger: deps.logger });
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
