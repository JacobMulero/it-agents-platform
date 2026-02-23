import type pg from 'pg';
import { wildcardMatch, type ApprovalPolicyConfig } from '@it-agents/shared';
import { getEffectiveApprovalPolicyForAgent } from '../groups/group-policy-service.js';
import { enqueueCommand } from '../command-queue-service.js';
import { createApprovalRequest } from '../../repositories/approval-request-repository.js';
import { getDiagnostic, getDiagnosticAction, updateActionExecution } from '../../repositories/diagnostic-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';

export interface ExecuteRecommendationDeps {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; warn: Function; error: Function };
}

export type ExecuteRecommendationResult =
  | { status: 'executing'; commandId: string }
  | { status: 'approval_required'; approvalRequestId: string }
  | { status: 'not_found' }
  | { status: 'invalid_action' }
  | { status: 'agent_not_found' }
  | { status: 'conflict' };

function requiresApproval(
  policy: ApprovalPolicyConfig,
  riskLevel: string,
  actionText: string,
): boolean {
  if (policy.mode === 'always-ask') return true;
  if (policy.mode === 'autonomous') return false;

  if (policy.mode === 'allowlist') {
    const allowlist = policy.allowlist ?? [];
    const allowed = allowlist.some((entry) => wildcardMatch(entry.action, actionText));
    return !allowed;
  }

  // critical-only: only require approval for critical risk (not high)
  return riskLevel === 'critical';
}

async function agentExists(pool: pg.Pool, tenantId: string, agentId: string): Promise<boolean> {
  return withTenantContext(pool, tenantId, async (client) => {
    const result = await client.query('SELECT 1 FROM agents WHERE id = $1', [agentId]);
    return (result.rowCount ?? 0) > 0;
  });
}

export async function executeDiagnosticRecommendation(
  deps: ExecuteRecommendationDeps,
  input: { tenantId: string; diagnosticId: string; recommendationIndex: number; agentId: string; skipApproval?: boolean },
): Promise<ExecuteRecommendationResult> {
  const { pool } = deps;
  const diagnostic = await getDiagnostic(pool, input.tenantId, input.diagnosticId);
  if (!diagnostic) return { status: 'not_found' };

  if (!(await agentExists(pool, input.tenantId, input.agentId))) {
    return { status: 'agent_not_found' };
  }

  if (diagnostic.agent_id !== input.agentId) {
    return { status: 'invalid_action' };
  }

  const action = await getDiagnosticAction(pool, input.tenantId, input.diagnosticId, input.recommendationIndex);
  if (!action) return { status: 'not_found' };
  const commandText = action.modified_command ?? action.command;
  if (!commandText) return { status: 'invalid_action' };
  if (action.execution_status && action.execution_status !== 'pending') {
    return { status: 'conflict' };
  }

  const policy = await getEffectiveApprovalPolicyForAgent({ pool, tenantId: input.tenantId, agentId: input.agentId });
  const approvalNeeded = !input.skipApproval && requiresApproval(policy, action.risk_level, commandText ?? action.description);

  if (approvalNeeded) {
    const approval = await createApprovalRequest(pool, input.tenantId, {
      agent_id: input.agentId,
      tenant_id: input.tenantId,
      action: `diagnostic_recommendation:${input.diagnosticId}:${input.recommendationIndex}`,
      context: {
        diagnostic_id: input.diagnosticId,
        recommendation_index: input.recommendationIndex,
        agent_id: input.agentId,
        command: commandText,
        risk_level: action.risk_level,
      },
      risk_level: action.risk_level as 'low' | 'medium' | 'high' | 'critical',
      timeout_minutes: policy.default_timeout_minutes,
    });

    return { status: 'approval_required', approvalRequestId: approval.id };
  }

  const { command } = await enqueueCommand(
    {
      pool,
      publishToServiceBus: deps.publishToServiceBus,
      logger: deps.logger,
    },
    {
      agent_id: input.agentId,
      tenant_id: input.tenantId,
      command: commandText,
      metadata: {
        diagnostic_id: input.diagnosticId,
        recommendation_index: input.recommendationIndex,
      },
    },
  );

  await updateActionExecution(pool, input.tenantId, input.diagnosticId, input.recommendationIndex, 'executing', command.id);

  return { status: 'executing', commandId: command.id };
}
