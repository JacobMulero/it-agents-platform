import type { ServiceBusClient as AzureSBClient } from '@azure/service-bus';
import type pg from 'pg';
import { TOPIC_INVENTORY, SUB_INVENTORY_HANDLER } from '../infra/service-bus/constants.js';
import { ingestInventorySnapshot } from '../services/inventory/inventory-service.js';
import type { InventorySnapshotPayload } from '@it-agents/shared';

export interface InventoryListenerDeps {
  pool: pg.Pool;
  logger: { info: (msg: string | object, ...args: unknown[]) => void; warn: (msg: string | object, ...args: unknown[]) => void; error: (msg: string | object, ...args: unknown[]) => void };
}

export function startInventoryListener(
  sbClient: AzureSBClient,
  deps: InventoryListenerDeps,
): { close: () => Promise<void> } {
  const receiver = sbClient.createReceiver(TOPIC_INVENTORY, SUB_INVENTORY_HANDLER);

  receiver.subscribe({
    processMessage: async (message) => {
      try {
        const body = message.body as InventorySnapshotPayload;
        await ingestInventorySnapshot({ pool: deps.pool, logger: deps.logger }, body);
      } catch (error) {
        deps.logger.error({ error: (error as Error).message }, 'Error processing inventory snapshot');
      }
    },
    processError: async (args) => {
      deps.logger.error({ error: args.error.message }, 'Service Bus inventory receiver error');
    },
  });

  deps.logger.info('Inventory listener started');

  return {
    close: async () => {
      await receiver.close();
      deps.logger.info('Inventory listener stopped');
    },
  };
}
