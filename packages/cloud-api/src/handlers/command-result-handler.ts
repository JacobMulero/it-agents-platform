import type pg from 'pg';
import type { CommandResult } from '@it-agents/shared';
import { processCommandResult } from '../services/command-result-service.js';
import { TOPIC_RESPONSES, SUB_RESPONSES_HANDLER } from '../infra/service-bus/constants.js';

export interface ResultHandlerDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  maxDbOutputBytes?: number;
}

export interface ServiceBusMessage {
  body: unknown;
}

export interface ServiceBusReceiver {
  subscribe(handlers: {
    processMessage: (msg: ServiceBusMessage) => Promise<void>;
    processError: (err: Error) => Promise<void>;
  }): void;
  close(): Promise<void>;
}

export interface ServiceBusClient {
  createReceiver(topic: string, subscription: string): ServiceBusReceiver;
  close(): Promise<void>;
}

export async function handleResultMessage(
  message: ServiceBusMessage,
  deps: ResultHandlerDeps,
): Promise<void> {
  const { logger } = deps;

  let result: CommandResult;
  try {
    result = message.body as CommandResult;
    if (!result.command_id || !result.agent_id || !result.status) {
      throw new Error('Invalid CommandResult: missing required fields');
    }
  } catch (error) {
    logger.error({ error: (error as Error).message }, 'Failed to parse command result message');
    return; // ACK - don't retry malformed messages
  }

  await processCommandResult(result, {
    pool: deps.pool,
    logger: deps.logger,
    maxDbOutputBytes: deps.maxDbOutputBytes,
  });
}

export function startResultHandler(
  sbClient: ServiceBusClient,
  deps: ResultHandlerDeps,
): { stop: () => Promise<void> } {
  const receiver = sbClient.createReceiver(TOPIC_RESPONSES, SUB_RESPONSES_HANDLER);

  receiver.subscribe({
    processMessage: async (message) => {
      try {
        await handleResultMessage(message, deps);
      } catch (error) {
        deps.logger.error({ error: (error as Error).message }, 'Error processing result message');
      }
    },
    processError: async (error) => {
      deps.logger.error({ error: error.message }, 'Service Bus result receiver error');
    },
  });

  deps.logger.info(
    { topic: TOPIC_RESPONSES, subscription: SUB_RESPONSES_HANDLER },
    'Command result handler started',
  );

  return {
    stop: async () => {
      await receiver.close();
      deps.logger.info('Command result handler stopped');
    },
  };
}
