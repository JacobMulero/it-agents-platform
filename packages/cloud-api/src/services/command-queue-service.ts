import type pg from 'pg';
import { randomUUID } from 'node:crypto';
import type { CommandType } from '@it-agents/shared';
import {
  createCommand,
  findCommandByIdempotencyKey,
  findPendingCommandsByAgent,
} from '../repositories/command-repository.js';
import type { CommandRow, CreateCommandData } from '../repositories/command-repository.js';

export interface QueueCommandInput {
  agent_id: string;
  tenant_id: string;
  command: string;
  timeout_seconds?: number;
  ttl_seconds?: number;
  idempotency_key?: string;
  metadata?: Record<string, unknown>;
  type?: CommandType;
}

export interface CommandQueueDeps {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; error: Function };
}

export async function enqueueCommand(
  deps: CommandQueueDeps,
  input: QueueCommandInput,
): Promise<{ command: CommandRow; created: boolean }> {
  const { pool, publishToServiceBus, logger } = deps;

  const idempotencyKey = input.idempotency_key ?? randomUUID();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Check idempotency
    const existing = await findCommandByIdempotencyKey(client, input.tenant_id, idempotencyKey);
    if (existing) {
      await client.query('COMMIT');
      logger.info({ commandId: existing.id }, 'Idempotent command: returning existing');
      return { command: existing, created: false };
    }

    const data: CreateCommandData = {
      agent_id: input.agent_id,
      tenant_id: input.tenant_id,
      command: input.command,
      timeout_seconds: input.timeout_seconds,
      ttl_seconds: input.ttl_seconds,
      idempotency_key: idempotencyKey,
      metadata: input.metadata,
      type: input.type,
    };

    const command = await createCommand(client, data);
    await client.query('COMMIT');

    // Publish to Service Bus (after commit - at-least-once delivery)
    try {
      await publishToServiceBus('agent-commands', {
        id: command.id,
        agent_id: command.agent_id,
        tenant_id: command.tenant_id,
        command: command.command,
        timeout_seconds: command.timeout_seconds,
        created_at: command.created_at,
        type: command.type,
      });
    } catch (error) {
      logger.error({ commandId: command.id, error: (error as Error).message }, 'Failed to publish command to Service Bus');
      // Command is persisted; agent can fetch pending commands on reconnect
    }

    logger.info({ commandId: command.id, agentId: command.agent_id }, 'Command enqueued');
    return { command, created: true };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function getPendingCommands(
  deps: CommandQueueDeps,
  agentId: string,
): Promise<CommandRow[]> {
  const client = await deps.pool.connect();
  try {
    return await findPendingCommandsByAgent(client, agentId);
  } finally {
    client.release();
  }
}
