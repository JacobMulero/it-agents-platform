import type pg from 'pg';
import type { Alert, AlertRule, RemediationPolicy } from '@it-agents/shared';
import { findAlertById, updateAlert } from '../../repositories/alerts-repository.js';
import { findAlertRuleById } from '../../repositories/alert-rules-repository.js';
import {
  findRunbookById,
  createRunbookExecution,
  updateRunbookExecution,
  findRunbookExecutionById,
  findActiveRunbookExecutionByAgent,
} from '../../repositories/runbook-repository.js';
import { withTenantContext } from '../../db/tenant-context.js';
import {
  insertSelfHealingLog,
  insertSelfHealingMetric,
  findLatestSelfHealingExecution,
  incrementRemediationFailure,
  resetRemediationFailureCount,
} from '../../repositories/self-healing-repository.js';
import { createRunbookExecutionEngine, createDefaultCommandExecutor, type CommandExecutor } from '../runbooks/runbook-execution-engine.js';
import { createApprovalRequest, findApprovalById } from '../../repositories/approval-request-repository.js';

export interface SelfHealingDecision {
  decision: 'executed' | 'approval_requested' | 'notify_only' | 'skipped' | 'failed';
  reason: string;
  executionId?: string;
  approvalRequestId?: string;
}

export interface SelfHealingOrchestratorDeps {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; warn: Function; error: Function };
  commandExecutor?: CommandExecutor;
  now?: () => Date;
  aiDecisionLogger?: {
    recordDecision: (input: {
      tenant_id: string;
      agent_id: string | null;
      decision_type: 'self_healing';
      prompt_sent: string;
      response_received?: string | null;
      context?: Record<string, unknown>;
      decision_made?: string | null;
      action_result?: string | null;
      model_used?: string | null;
      confidence_level?: number | null;
      tokens_used?: number | null;
      duration_ms?: number | null;
    }) => Promise<void>;
  };
}

interface HandleAlertInput {
  tenantId: string;
  alertId: string;
}

interface HandleApprovalInput {
  tenantId: string;
  approvalRequestId: string;
  decision: 'approved' | 'rejected';
  decidedBy?: string;
}

function buildDecision(
  decision: SelfHealingDecision['decision'],
  reason: string,
  extra: Partial<SelfHealingDecision> = {},
): SelfHealingDecision {
  return { decision, reason, ...extra };
}

export function createSelfHealingOrchestrator(deps: SelfHealingOrchestratorDeps) {
  const now = deps.now ?? (() => new Date());
  const commandExecutor = deps.commandExecutor ?? createDefaultCommandExecutor({
    pool: deps.pool,
    publishToServiceBus: deps.publishToServiceBus,
    logger: deps.logger,
  });

  async function getAgentStatus(tenantId: string, agentId: string): Promise<string | null> {
    return withTenantContext(deps.pool, tenantId, async (client) => {
      const { rows } = await client.query<{ status: string }>(
        'SELECT status FROM agents WHERE id = $1',
        [agentId],
      );
      return rows[0]?.status ?? null;
    });
  }

  function normalizePolicy(rule: AlertRule): RemediationPolicy {
    return rule.remediation_policy ?? 'notify-only';
  }

  async function logDecision(alert: Alert, rule: AlertRule, decision: SelfHealingDecision): Promise<void> {
    try {
      await insertSelfHealingLog(deps.pool, alert.tenant_id, {
        alert_id: alert.id,
        rule_id: rule.id,
        agent_id: alert.agent_id,
        decision: decision.decision,
        reason: decision.reason,
        details: {
          policy: rule.remediation_policy,
          runbook_id: rule.remediation_runbook_id ?? null,
          execution_id: decision.executionId ?? null,
          approval_request_id: decision.approvalRequestId ?? null,
        },
      });
      if (deps.aiDecisionLogger) {
        await deps.aiDecisionLogger.recordDecision({
          tenant_id: alert.tenant_id,
          agent_id: alert.agent_id,
          decision_type: 'self_healing',
          prompt_sent: `Self-healing decision for alert ${alert.id}`,
          response_received: decision.reason,
          context: {
            alert_id: alert.id,
            rule_id: rule.id,
            policy: rule.remediation_policy,
            runbook_id: rule.remediation_runbook_id ?? null,
            execution_id: decision.executionId ?? null,
            approval_request_id: decision.approvalRequestId ?? null,
          },
          decision_made: decision.decision,
          action_result: decision.executionId ?? decision.approvalRequestId ?? null,
        });
      }
    } catch (err) {
      deps.logger.warn('Failed to log self-healing decision', err);
    }
  }

  async function shouldSkipForCooldown(rule: AlertRule, alert: Alert): Promise<boolean> {
    const cooldownMinutes = rule.remediation_cooldown_minutes ?? 30;
    const last = await findLatestSelfHealingExecution(deps.pool, alert.tenant_id, rule.id, alert.agent_id);
    if (!last) return false;
    const elapsedMs = now().getTime() - last.getTime();
    return elapsedMs < cooldownMinutes * 60 * 1000;
  }

  async function executeRunbook(alert: Alert, rule: AlertRule): Promise<SelfHealingDecision> {
    const runbookId = rule.remediation_runbook_id;
    if (!runbookId) {
      return buildDecision('skipped', 'no_runbook');
    }

    const runbook = await findRunbookById(deps.pool, alert.tenant_id, runbookId);
    if (!runbook || !runbook.enabled) {
      return buildDecision('skipped', 'runbook_unavailable');
    }

    const agentStatus = await getAgentStatus(alert.tenant_id, alert.agent_id);
    if (!agentStatus || agentStatus !== 'online') {
      return buildDecision('skipped', 'agent_offline');
    }

    const activeExecution = await findActiveRunbookExecutionByAgent(deps.pool, alert.tenant_id, alert.agent_id);
    if (activeExecution) {
      return buildDecision('skipped', 'agent_busy');
    }

    if (await shouldSkipForCooldown(rule, alert)) {
      return buildDecision('skipped', 'cooldown');
    }

    const execution = await createRunbookExecution(deps.pool, alert.tenant_id, {
      runbook_id: runbook.id,
      agent_id: alert.agent_id,
      trigger: 'alert',
      trigger_id: alert.id,
      status: 'running',
      current_step: 0,
      step_results: [],
    });

    await updateAlert(deps.pool, alert.tenant_id, alert.id, {
      remediation_status: 'running',
      remediation_error: null,
    });

    await insertSelfHealingMetric(deps.pool, alert.tenant_id, {
      rule_id: rule.id,
      agent_id: alert.agent_id,
      alert_id: alert.id,
      runbook_execution_id: execution.id,
      executed_at: now().toISOString(),
      resolved: false,
    });

    const engine = createRunbookExecutionEngine({
      store: {
        getExecution: (tenantId, executionId) => findRunbookExecutionById(deps.pool, tenantId, executionId),
        updateExecution: (tenantId, executionId, updates) => updateRunbookExecution(deps.pool, tenantId, executionId, updates),
        getRunbook: (tenantId, runbookIdArg) => findRunbookById(deps.pool, tenantId, runbookIdArg),
      },
      commandExecutor,
      logger: deps.logger,
    });

    await engine.runExecution({ tenantId: alert.tenant_id, executionId: execution.id, runbook });

    const updatedExecution = await findRunbookExecutionById(deps.pool, alert.tenant_id, execution.id);
    if (!updatedExecution) {
      return buildDecision('failed', 'execution_missing', { executionId: execution.id });
    }

    if (updatedExecution.status === 'completed') {
      await updateAlert(deps.pool, alert.tenant_id, alert.id, {
        remediation_status: 'succeeded',
        remediation_error: null,
      });

      // Reset consecutive failure counter on success
      await resetRemediationFailureCount(deps.pool, alert.tenant_id, rule.id);

      return buildDecision('executed', 'policy:auto-execute', { executionId: execution.id });
    }

    const lastFailure = Array.isArray(updatedExecution.step_results)
      ? [...updatedExecution.step_results].reverse().find((step) => step.status === 'failure')
      : null;

    await updateAlert(deps.pool, alert.tenant_id, alert.id, {
      remediation_status: 'failed',
      remediation_error: lastFailure?.error ?? 'runbook_failed',
    });

    // Increment consecutive failure counter; auto-disable after threshold
    const escalation = await incrementRemediationFailure(deps.pool, alert.tenant_id, rule.id);
    if (escalation.disabled) {
      deps.logger.warn(
        `Self-healing auto-disabled for rule ${rule.id} (tenant ${alert.tenant_id}) after ${escalation.count} consecutive failures`,
      );
    }

    return buildDecision('failed', 'runbook_failed', { executionId: execution.id });
  }

  async function handleAlertFired(input: HandleAlertInput): Promise<SelfHealingDecision | null> {
    const alert = await findAlertById(deps.pool, input.tenantId, input.alertId);
    if (!alert) return null;

    const rule = await findAlertRuleById(deps.pool, input.tenantId, alert.rule_id);
    if (!rule) return null;

    if (!rule.remediation_runbook_id) {
      const decision = buildDecision('skipped', 'no_runbook');
      await logDecision(alert, rule, decision);
      return decision;
    }

    // Skip if remediation was auto-disabled due to repeated failures
    if (rule.remediation_disabled_at) {
      const decision = buildDecision('skipped', 'remediation_disabled');
      await logDecision(alert, rule, decision);
      return decision;
    }

    const policy = normalizePolicy(rule);

    if (policy !== 'notify-only') {
      const agentStatus = await getAgentStatus(alert.tenant_id, alert.agent_id);
      if (!agentStatus || agentStatus !== 'online') {
        const decision = buildDecision('skipped', 'agent_offline');
        await logDecision(alert, rule, decision);
        return decision;
      }
    }
    if (policy === 'notify-only') {
      await updateAlert(deps.pool, alert.tenant_id, alert.id, {
        remediation_status: 'skipped',
        remediation_error: null,
      });
      const decision = buildDecision('notify_only', 'policy:notify-only');
      await logDecision(alert, rule, decision);
      return decision;
    }

    if (policy === 'require-approval') {
      const approval = await createApprovalRequest(deps.pool, alert.tenant_id, {
        agent_id: alert.agent_id,
        tenant_id: alert.tenant_id,
        action: `self_healing:${alert.id}`,
        context: {
          alert_id: alert.id,
          rule_id: rule.id,
          runbook_id: rule.remediation_runbook_id,
          agent_id: alert.agent_id,
          policy,
        },
        risk_level: 'high',
        timeout_minutes: 60,
      });

      await updateAlert(deps.pool, alert.tenant_id, alert.id, {
        remediation_status: 'pending',
        remediation_error: null,
      });

      const decision = buildDecision('approval_requested', 'policy:require-approval', {
        approvalRequestId: approval.id,
      });
      await logDecision(alert, rule, decision);
      return decision;
    }

    const decision = await executeRunbook(alert, rule);
    await logDecision(alert, rule, decision);
    return decision;
  }

  async function handleApprovalDecision(input: HandleApprovalInput): Promise<SelfHealingDecision | null> {
    const request = await findApprovalById(deps.pool, input.tenantId, input.approvalRequestId);
    if (!request) return null;

    if (input.decision !== 'approved') {
      return buildDecision('skipped', 'approval_rejected', { approvalRequestId: request.id });
    }

    const context = request.context as {
      alert_id?: string;
      rule_id?: string;
      runbook_id?: string;
      agent_id?: string;
    };

    if (!context.alert_id || !context.runbook_id) {
      return buildDecision('skipped', 'approval_context_missing', { approvalRequestId: request.id });
    }

    const alert = await findAlertById(deps.pool, input.tenantId, context.alert_id);
    if (!alert) return null;

    const rule = await findAlertRuleById(deps.pool, input.tenantId, alert.rule_id);
    if (!rule) return null;

    const decision = await executeRunbook(alert, rule);
    await logDecision(alert, rule, decision);
    return decision;
  }

  return {
    handleAlertFired,
    handleApprovalDecision,
  };
}
