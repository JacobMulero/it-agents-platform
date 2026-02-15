import type pg from 'pg';
import { ServiceBusClient } from '@azure/service-bus';
import type { ServiceBusReceivedMessage, ProcessErrorArgs } from '@azure/service-bus';
import { hashToken } from './token-generator.js';
import { generateApiKey } from './api-key-generator.js';
import type { RegistrationTokenRow } from './registration-validator.js';
import { validateToken, validateTenantLimits } from './registration-validator.js';
import { incrementTokenUseCount } from '../../repositories/registration-token-repository.js';
import { findAgentByFingerprint, createAgent, countAgentsByTenant } from '../../repositories/agent-repository.js';
import { findTenantById } from '../../repositories/tenant-repository.js';
import { createAgentConfiguration } from '../../repositories/agent-config-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';
import {
  TOPIC_REGISTRATION,
  SUB_REGISTRATION_HANDLER,
} from '../../infra/service-bus/constants.js';

export interface RegistrationMessage {
  registration_token: string;
  fingerprint: string;
  hostname: string;
  os: string;
  os_version: string;
  agent_version: string;
  requested_name?: string;
}

export interface ProcessorDeps {
  pool: pg.Pool;
  sendResponse: (tenantId: string, payload: unknown, correlationId?: string) => Promise<void>;
  logger: { info: Function; error: Function };
}

export type ProcessResult =
  | { success: true; agent_id: string; tenant_id: string }
  | { success: false; reason: string; message: string };

export async function processRegistration(
  msg: RegistrationMessage,
  deps: ProcessorDeps,
  correlationId?: string,
): Promise<ProcessResult> {
  const { pool, sendResponse, logger } = deps;

  // 1. Hash token and lookup cross-tenant (no RLS)
  const tokenHash = hashToken(msg.registration_token);
  const { rows: tokenRows } = (await pool.query(
    'SELECT id, tenant_id, token_hash, type, max_uses, use_count, expires_at, revoked FROM registration_tokens WHERE token_hash = $1',
    [tokenHash],
  )) as unknown as { rows: RegistrationTokenRow[] };
  const token = tokenRows[0] ?? null;

  // 2. Validate token
  const tokenResult = validateToken(token);
  if (!tokenResult.valid) {
    const error = { success: false as const, reason: tokenResult.reason, message: tokenResult.message };
    logger.info({ reason: tokenResult.reason }, 'Registration rejected');
    await sendResponse('', { error: tokenResult.reason, message: tokenResult.message }, correlationId);
    return error;
  }

  const tenantId = token.tenant_id;
  const tokenId = token.id;

  // 3. All remaining operations within tenant context (RLS + transaction)
  const result = await withTenantContext(pool, tenantId, async (client) => {
    // Check fingerprint for idempotency
    const existingAgent = await findAgentByFingerprint(client, tenantId, msg.fingerprint);
    if (existingAgent) {
      // Idempotent: return existing agent data without creating duplicate
      logger.info({ agentId: existingAgent.id, tenantId }, 'Idempotent registration - agent already exists');
      await sendResponse(tenantId, {
        agent_id: existingAgent.id,
        tenant_id: existingAgent.tenant_id,
        name: msg.requested_name ?? msg.hostname,
      }, correlationId);
      return { success: true as const, agent_id: existingAgent.id, tenant_id: tenantId };
    }

    // Validate tenant limits
    const tenant = await findTenantById(client, tenantId);
    const agentCount = await countAgentsByTenant(client, tenantId);
    const limitsResult = validateTenantLimits(agentCount, tenant!.max_agents);
    if (!limitsResult.valid) {
      logger.info({ reason: limitsResult.reason, tenantId }, 'Registration rejected');
      await sendResponse(tenantId, { error: limitsResult.reason, message: limitsResult.message }, correlationId);
      return { success: false as const, reason: limitsResult.reason, message: limitsResult.message };
    }

    // Generate API key and create agent
    const apiKey = generateApiKey();
    const agentName = msg.requested_name ?? msg.hostname;
    const agent = await createAgent(client, {
      tenant_id: tenantId,
      name: agentName,
      hostname: msg.hostname,
      fingerprint: msg.fingerprint,
      os_info: { os: msg.os, os_version: msg.os_version },
      version: msg.agent_version,
      api_key_hash: apiKey.hash,
    });

    // Create default configuration (same transaction)
    await createAgentConfiguration(client, agent.id, tenantId);

    // Increment token use count (same transaction)
    await incrementTokenUseCount(client, tokenId);

    logger.info({ agentId: agent.id, tenantId }, 'Agent registered successfully');

    // Send response to agent
    await sendResponse(tenantId, {
      agent_id: agent.id,
      api_key: apiKey.plain,
      tenant_id: tenantId,
      name: agentName,
    }, correlationId);

    return { success: true as const, agent_id: agent.id, tenant_id: tenantId };
  });

  return result;
}

export interface ListenerDeps extends ProcessorDeps {
  serviceBusConnectionString: string;
}

export function startRegistrationListener(deps: ListenerDeps): { close: () => Promise<void> } {
  const sbClient = new ServiceBusClient(deps.serviceBusConnectionString);
  const receiver = sbClient.createReceiver(TOPIC_REGISTRATION, SUB_REGISTRATION_HANDLER);

  receiver.subscribe({
    processMessage: async (message: ServiceBusReceivedMessage) => {
      const body = message.body as RegistrationMessage;
      const correlationId = message.correlationId as string | undefined;
      try {
        const result = await processRegistration(body, deps, correlationId);
        // Always complete: validation errors are terminal, not retryable
        await receiver.completeMessage(message);
        if (!result.success) {
          deps.logger.info({ reason: result.reason }, 'Registration message completed with error');
        }
      } catch (error) {
        // DB errors → abandon for retry
        deps.logger.error({ error }, 'Registration processing failed, abandoning message');
        await receiver.abandonMessage(message);
      }
    },
    processError: async (args: ProcessErrorArgs) => {
      deps.logger.error({ error: args.error }, 'Service Bus receiver error');
    },
  });

  deps.logger.info('Registration listener started');

  return {
    close: async () => {
      await receiver.close();
      await sbClient.close();
    },
  };
}
