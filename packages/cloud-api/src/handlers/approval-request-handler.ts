import type { CreateApprovalInput, ApprovalRequestDto } from '../repositories/approval-request-repository.js';
import type { ApprovalRequestedEvent } from '@it-agents/shared';

export interface ApprovalRequestHandlerDeps {
  createApprovalRequest: (tenantId: string, input: CreateApprovalInput) => Promise<ApprovalRequestDto>;
  emitWsEvent: (tenantId: string, event: ApprovalRequestedEvent) => void;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface ApprovalRequestMessage {
  type: 'approval_request';
  request_id: string;
  agent_id: string;
  tenant_id: string;
  action: string;
  context: Record<string, unknown>;
  risk_level: string;
  timeout_minutes: number;
}

interface ServiceBusMessage {
  body: unknown;
}

function isValidMessage(body: unknown): body is ApprovalRequestMessage {
  if (!body || typeof body !== 'object') return false;
  const msg = body as Record<string, unknown>;
  return (
    msg.type === 'approval_request' &&
    typeof msg.agent_id === 'string' &&
    typeof msg.tenant_id === 'string' &&
    typeof msg.action === 'string' &&
    typeof msg.timeout_minutes === 'number'
  );
}

export async function handleApprovalRequestMessage(
  message: ServiceBusMessage,
  deps: ApprovalRequestHandlerDeps,
): Promise<void> {
  const { logger } = deps;

  if (!isValidMessage(message.body)) {
    logger.error('Invalid approval_request message received, ignoring');
    return;
  }

  const msg = message.body;

  const created = await deps.createApprovalRequest(msg.tenant_id, {
    agent_id: msg.agent_id,
    tenant_id: msg.tenant_id,
    action: msg.action,
    context: msg.context ?? {},
    risk_level: msg.risk_level as 'low' | 'medium' | 'high' | 'critical',
    timeout_minutes: msg.timeout_minutes,
  });

  deps.emitWsEvent(msg.tenant_id, {
    type: 'approval_requested',
    requestId: created.id,
    agentId: msg.agent_id,
    action: msg.action,
    riskLevel: msg.risk_level,
    timeout: msg.timeout_minutes,
    timestamp: new Date().toISOString(),
  });

  logger.info(`Approval request ${created.id} created for agent ${msg.agent_id}`);
}
