import type { Alert, AlertRule, AIDecisionType } from '@it-agents/shared';
import { buildAnalysisPrompt } from './analysis-prompt-builder.js';

export interface AnalysisServiceDeps {
  sendCommand: (cmd: {
    tenant_id: string;
    agent_id: string;
    type: string;
    payload: Record<string, unknown>;
  }) => Promise<{ id: string }>;
  updateRuleLastAnalysis: (ruleId: string, timestamp: string) => Promise<void>;
  updateAlertCommandId: (alertId: string, commandId: string) => Promise<void>;
  recordDecision?: (input: {
    tenant_id: string;
    agent_id: string | null;
    decision_type: AIDecisionType;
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
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface AnalysisServiceConfig {
  cooldownMs?: number;
}

export class AlertAnalysisService {
  private readonly deps: AnalysisServiceDeps;
  private readonly cooldownMs: number;

  constructor(deps: AnalysisServiceDeps, config: AnalysisServiceConfig = {}) {
    this.deps = deps;
    this.cooldownMs = config.cooldownMs ?? 15 * 60 * 1000;
  }

  async onAlertFired(alert: Alert, rule: AlertRule): Promise<void> {
    if (!rule.auto_analyze) return;

    if (this.isCooldownActive(rule)) {
      this.deps.logger.info(
        `Skipping analysis for rule ${rule.id}: cooldown active`,
      );
      return;
    }

    const agentId = alert.agent_id;
    const prompt = buildAnalysisPrompt(rule.analysis_prompt ?? null, {
      alert_name: rule.name,
      metric_name: rule.metric_name,
      condition: this.formatCondition(rule),
      duration: `${rule.duration_seconds}s`,
      metric_value: alert.metric_value ?? 0,
    });

    try {
      if (this.deps.recordDecision) {
        await this.deps.recordDecision({
          tenant_id: alert.tenant_id,
          agent_id: alert.agent_id,
          decision_type: 'alert_analysis',
          prompt_sent: prompt,
          response_received: null,
          context: {
            alert_id: alert.id,
            rule_id: rule.id,
            metric_name: rule.metric_name,
            metric_value: alert.metric_value ?? 0,
          },
        });
      }

      const cmd = await this.deps.sendCommand({
        tenant_id: alert.tenant_id,
        agent_id: agentId,
        type: 'run_prompt',
        payload: { prompt, source: 'alert_analysis', alert_id: alert.id, rule_id: rule.id },
      });

      await this.deps.updateRuleLastAnalysis(rule.id, new Date().toISOString());
      await this.deps.updateAlertCommandId(alert.id, cmd.id);
    } catch (err) {
      this.deps.logger.warn(`Failed to send analysis command for alert ${alert.id}:`, err);
    }
  }

  private isCooldownActive(rule: AlertRule): boolean {
    if (!rule.last_analysis_at) return false;
    const elapsed = Date.now() - new Date(rule.last_analysis_at).getTime();
    return elapsed < this.cooldownMs;
  }

  private formatCondition(rule: AlertRule): string {
    if (rule.condition.type === 'threshold') {
      return `${rule.condition.operator} ${rule.condition.value}`;
    }
    if (rule.condition.type === 'absence') {
      return 'no data received';
    }
    return 'value changed';
  }
}
