import type pg from 'pg';
import type { CommandResult, CommandStatus, ThresholdCondition } from '@it-agents/shared';
import { findCommandById } from '../repositories/command-repository.js';
import { appEvents } from '../events/event-emitter.js';
import { appendRecommendationResult, getDiagnostic, updateActionEffectiveness, updateActionExecution } from '../repositories/diagnostic-repository.js';
import { findAlertById } from '../repositories/alerts-repository.js';
import { findAlertRuleById } from '../repositories/alert-rules-repository.js';
import { queryMetrics } from '../repositories/metrics-repository.js';
import { evaluateThreshold } from './alerts/evaluators/threshold-evaluator.js';

export interface CommandResultDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  maxDbOutputBytes?: number;
  recommendationEvaluationDelayMs?: number;
  scheduleRecommendationEvaluation?: (fn: () => Promise<void>) => void;
  rateLimiter?: {
    checkServiceBusLimit: (tenantId: string) => Promise<{ allowed: boolean }>;
    checkAgentCommandResultLimit: (tenantId: string, agentId: string) => Promise<{ allowed: boolean }>;
  };
}

const TERMINAL_STATUSES: CommandStatus[] = ['success', 'failure', 'timeout', 'expired', 'cancelled'];

export interface ProcessResultOutput {
  processed: boolean;
  reason?: string;
}

export async function processCommandResult(
  result: CommandResult,
  deps: CommandResultDeps,
): Promise<ProcessResultOutput> {
  const { pool, logger } = deps;
  const maxDbOutput = deps.maxDbOutputBytes ?? 64 * 1024; // 64KB

  const client = await pool.connect();
  try {
    // Find the command
    const command = await findCommandById(client, result.command_id);

    if (!command) {
      logger.warn({ commandId: result.command_id }, 'Result for unknown command, ignoring');
      return { processed: false, reason: 'command_not_found' };
    }

    // Check if command is already in terminal state (idempotent)
    if (TERMINAL_STATUSES.includes(command.status)) {
      logger.warn(
        { commandId: result.command_id, currentStatus: command.status },
        'Result for command already in terminal state',
      );
      return { processed: false, reason: 'already_terminal' };
    }

    if (deps.rateLimiter) {
      const sbDecision = await deps.rateLimiter.checkServiceBusLimit(command.tenant_id);
      if (!sbDecision.allowed) {
        logger.warn({ commandId: result.command_id, tenantId: command.tenant_id }, 'Rate limit exceeded for tenant service bus messages, dropping command result');
        return { processed: false, reason: 'rate_limited' };
      }

      const agentDecision = await deps.rateLimiter.checkAgentCommandResultLimit(command.tenant_id, result.agent_id);
      if (!agentDecision.allowed) {
        logger.warn({ commandId: result.command_id, agentId: result.agent_id, tenantId: command.tenant_id }, 'Rate limit exceeded for agent command results, dropping command result');
        return { processed: false, reason: 'rate_limited' };
      }
    }

    // Sanitize output (replace non-UTF8 bytes)
    const sanitizedOutput = sanitizeOutput(result.output ?? '', maxDbOutput);
    const sanitizedError = result.error_message ? sanitizeOutput(result.error_message, maxDbOutput) : null;

    // Update command in BD
    await client.query(
      `UPDATE commands SET
        status = $2,
        exit_code = $3,
        output = $4,
        error_message = $5,
        started_at = $6,
        completed_at = $7,
        updated_at = NOW()
       WHERE id = $1`,
      [
        result.command_id,
        result.status,
        result.exit_code,
        sanitizedOutput,
        sanitizedError,
        result.started_at,
        result.completed_at,
      ],
    );

    // Emit event for WebSocket (future HIST-029)
    appEvents.emit('command_completed', {
      command_id: result.command_id,
      agent_id: result.agent_id,
      tenant_id: command.tenant_id,
      status: result.status,
      timestamp: new Date().toISOString(),
    });

    await handleRecommendationResult({
      command,
      result,
      deps,
      sanitizedOutput,
      sanitizedError,
    });

    logger.info(
      { commandId: result.command_id, status: result.status, durationMs: result.duration_ms },
      'Command result processed',
    );

    return { processed: true };
  } finally {
    client.release();
  }
}

function sanitizeOutput(output: string, maxBytes: number): string {
  // Replace non-UTF8 characters
  const sanitized = Buffer.from(output, 'utf-8').toString('utf-8');

  // Truncate if needed
  const buffer = Buffer.from(sanitized, 'utf-8');
  if (buffer.length <= maxBytes) return sanitized;

  return buffer.subarray(0, maxBytes).toString('utf-8') +
    '\n[OUTPUT TRUNCATED - full output not stored]';
}

function isWorsened(condition: ThresholdCondition, current: number, baseline: number): boolean {
  switch (condition.operator) {
    case '>':
    case '>=':
      return current > baseline;
    case '<':
    case '<=':
      return current < baseline;
    case '==':
      return current !== baseline;
    default:
      return false;
  }
}

async function evaluateRecommendationEffectiveness(
  deps: CommandResultDeps,
  tenantId: string,
  diagnosticId: string,
): Promise<'resolved' | 'no_change' | 'worsened'> {
  const diagnostic = await getDiagnostic(deps.pool, tenantId, diagnosticId);
  if (!diagnostic?.alert_id) return 'no_change';

  const alert = await findAlertById(deps.pool, tenantId, diagnostic.alert_id);
  if (!alert) return 'no_change';

  const rule = await findAlertRuleById(deps.pool, tenantId, alert.rule_id);
  if (!rule || rule.type !== 'threshold') return 'no_change';

  const now = new Date();
  const from = new Date(now.getTime() - rule.duration_seconds * 1000);
  const points = await queryMetrics(deps.pool, tenantId, {
    agent_id: alert.agent_id,
    metric_name: rule.metric_name,
    from: from.toISOString(),
    to: now.toISOString(),
    limit: 1000,
  });

  const evalPoints = points.map((p) => ({ value: p.metric_value, timestamp: p.collected_at }));
  const evaluation = evaluateThreshold(rule.condition as ThresholdCondition, evalPoints);

  if (!evaluation.triggered) return 'resolved';

  if (alert.metric_value == null || evaluation.value == null) return 'no_change';

  return isWorsened(rule.condition as ThresholdCondition, evaluation.value, alert.metric_value)
    ? 'worsened'
    : 'no_change';
}

async function handleRecommendationResult(input: {
  command: Awaited<ReturnType<typeof findCommandById>>;
  result: CommandResult;
  deps: CommandResultDeps;
  sanitizedOutput: string;
  sanitizedError: string | null;
}): Promise<void> {
  const { command, result, deps, sanitizedOutput, sanitizedError } = input;

  if (!command?.metadata || typeof command.metadata !== 'object') return;

  const diagnosticId = (command.metadata as Record<string, unknown>).diagnostic_id;
  const recommendationIndex = (command.metadata as Record<string, unknown>).recommendation_index;
  if (typeof diagnosticId !== 'string' || typeof recommendationIndex !== 'number') return;

  const executionStatus = result.status === 'success' ? 'completed' : 'failed';

  await updateActionExecution(
    deps.pool,
    command.tenant_id,
    diagnosticId,
    recommendationIndex,
    executionStatus as 'completed' | 'failed',
    command.id,
  );

  await appendRecommendationResult(deps.pool, command.tenant_id, diagnosticId, {
    command_id: command.id,
    recommendation_index: recommendationIndex,
    status: result.status,
    output: sanitizedOutput,
    error_message: sanitizedError,
    completed_at: result.completed_at,
  });

  if (result.status !== 'success') {
    appEvents.emit('recommendation_executed', {
      tenant_id: command.tenant_id,
      diagnostic_id: diagnosticId,
      recommendation_index: recommendationIndex,
      command_id: command.id,
      status: 'failed',
      effectiveness: null,
      timestamp: new Date().toISOString(),
    });
    return;
  }

  const delayMs = deps.recommendationEvaluationDelayMs ?? 60_000;
  const schedule = deps.scheduleRecommendationEvaluation;

  const runEvaluation = async () => {
    try {
      const effectiveness = await evaluateRecommendationEffectiveness(deps, command.tenant_id, diagnosticId);
      await updateActionEffectiveness(
        deps.pool,
        command.tenant_id,
        diagnosticId,
        recommendationIndex,
        effectiveness,
      );
      appEvents.emit('recommendation_executed', {
        tenant_id: command.tenant_id,
        diagnostic_id: diagnosticId,
        recommendation_index: recommendationIndex,
        command_id: command.id,
        status: 'completed',
        effectiveness,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      deps.logger.warn({ diagnosticId, err }, 'Failed to evaluate recommendation effectiveness');
    }
  };

  if (schedule) {
    schedule(async () => {
      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
      await runEvaluation();
    });
  } else {
    setTimeout(() => {
      runEvaluation().catch(() => {});
    }, delayMs);
  }
}
