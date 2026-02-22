import type { AlertRule, Alert, AlertResolvedBy } from '@it-agents/shared';
import { evaluateThreshold } from './evaluators/threshold-evaluator.js';
import type { MetricDataPoint } from './evaluators/threshold-evaluator.js';

export interface EvaluationJobDeps {
  listEnabledRules: () => Promise<AlertRule[]>;
  queryMetrics: (tenantId: string, agentId: string, metricName: string, fromSeconds: number) => Promise<MetricDataPoint[]>;
  findActiveAlert: (tenantId: string, ruleId: string, agentId: string) => Promise<Partial<Alert> | null>;
  createAlert: (rule: AlertRule, agentId: string, value: number) => Promise<Partial<Alert>>;
  resolveAlert: (alertId: string, resolvedBy?: AlertResolvedBy) => Promise<Partial<Alert>>;
  emitAlertFired: (alert: Partial<Alert>, rule: AlertRule) => void;
  correlateIncidents?: (tenantId: string) => Promise<void>;
  logger: {
    info: (msg: string | object, ...args: unknown[]) => void;
    warn: (msg: string | object, ...args: unknown[]) => void;
    error: (msg: string | object, ...args: unknown[]) => void;
  };
}

export class AlertEvaluationJob {
  constructor(private readonly deps: EvaluationJobDeps) {}

  async evaluate(): Promise<void> {
    try {
      const rules = await this.deps.listEnabledRules();
      const tenantIds = new Set<string>();

      for (const rule of rules) {
        try {
          tenantIds.add(rule.tenant_id);
          await this.evaluateRule(rule);
        } catch (err) {
          this.deps.logger.error({ rule_id: rule.id, err }, 'Error evaluating alert rule');
        }
      }

      if (this.deps.correlateIncidents) {
        for (const tenantId of tenantIds) {
          try {
            await this.deps.correlateIncidents(tenantId);
          } catch (err) {
            this.deps.logger.error({ tenantId, err }, 'Error correlating incidents');
          }
        }
      }
    } catch (err) {
      this.deps.logger.error({ err }, 'Error in alert evaluation job');
    }
  }

  private async evaluateRule(rule: AlertRule): Promise<void> {
    const agentId = rule.agent_id;
    if (!agentId) {
      // TODO: evaluate for all agents in tenant (future enhancement)
      return;
    }

    if (rule.type === 'threshold') {
      await this.evaluateThresholdRule(rule, agentId);
    }
    // TODO: absence and change evaluators in future iterations
  }

  private async evaluateThresholdRule(rule: AlertRule, agentId: string): Promise<void> {
    const points = await this.deps.queryMetrics(
      rule.tenant_id,
      agentId,
      rule.metric_name,
      rule.duration_seconds,
    );

    const result = evaluateThreshold(
      rule.condition as { type: 'threshold'; operator: '>' | '>=' | '<' | '<=' | '=='; value: number },
      points,
    );

    const existingAlert = await this.deps.findActiveAlert(rule.tenant_id, rule.id, agentId);

    if (result.triggered) {
      if (!existingAlert) {
        const alert = await this.deps.createAlert(rule, agentId, result.value!);
        this.deps.emitAlertFired(alert, rule);
        this.deps.logger.info(
          { rule_id: rule.id, agent_id: agentId, value: result.value },
          'Alert fired',
        );
      }
      // Already active -> no-op
    } else {
      if (existingAlert) {
        const resolvedBy = existingAlert.remediation_status === 'succeeded' ? 'self-healing' : undefined;
        await this.deps.resolveAlert(existingAlert.id!, resolvedBy);
        this.deps.logger.info(
          { rule_id: rule.id, agent_id: agentId, alert_id: existingAlert.id },
          'Alert auto-resolved',
        );
      }
    }
  }
}
