import { describe, it, expect, vi } from 'vitest';
import {
  AlertAnalysisService,
  type AnalysisServiceDeps,
} from '../../../services/alerts/alert-analysis-service.js';
import type { AlertRule, Alert } from '@it-agents/shared';

function makeRule(overrides: Partial<AlertRule> = {}): AlertRule {
  return {
    id: 'rule-1',
    tenant_id: 'tenant-1',
    agent_id: 'agent-1',
    name: 'High CPU',
    metric_name: 'cpu.usage_percent',
    type: 'threshold',
    condition: { type: 'threshold', operator: '>', value: 90 },
    duration_seconds: 300,
    severity: 'critical',
    enabled: true,
    auto_analyze: true,
    analysis_prompt: null,
    last_analysis_at: null,
    remediation_runbook_id: null,
    remediation_policy: 'notify-only',
    remediation_cooldown_minutes: 30,
    created_at: '2026-02-18T00:00:00Z',
    updated_at: '2026-02-18T00:00:00Z',
    ...overrides,
  };
}

function makeAlert(overrides: Partial<Alert> = {}): Partial<Alert> {
  return {
    id: 'alert-1',
    tenant_id: 'tenant-1',
    agent_id: 'agent-1',
    rule_id: 'rule-1',
    status: 'active',
    metric_name: 'cpu.usage_percent',
    metric_value: 95,
    ...overrides,
  };
}

function makeDeps(overrides: Partial<AnalysisServiceDeps> = {}): AnalysisServiceDeps {
  return {
    sendCommand: vi.fn().mockResolvedValue({ id: 'cmd-1' }),
    updateRuleLastAnalysis: vi.fn().mockResolvedValue(undefined),
    updateAlertCommandId: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('AlertAnalysisService', () => {
  it('should send analysis command when auto_analyze is true and no cooldown', async () => {
    const deps = makeDeps();
    const service = new AlertAnalysisService(deps, { cooldownMs: 15 * 60 * 1000 });
    const rule = makeRule();
    const alert = makeAlert();

    await service.onAlertFired(alert as Alert, rule);

    expect(deps.sendCommand).toHaveBeenCalledTimes(1);
    expect(deps.updateRuleLastAnalysis).toHaveBeenCalled();
    expect(deps.updateAlertCommandId).toHaveBeenCalled();
  });

  it('should NOT send when auto_analyze is false', async () => {
    const deps = makeDeps();
    const service = new AlertAnalysisService(deps);
    const rule = makeRule({ auto_analyze: false });
    const alert = makeAlert();

    await service.onAlertFired(alert as Alert, rule);

    expect(deps.sendCommand).not.toHaveBeenCalled();
  });

  it('should NOT send when cooldown is active', async () => {
    const deps = makeDeps();
    const service = new AlertAnalysisService(deps, { cooldownMs: 15 * 60 * 1000 });
    const recentAnalysis = new Date(Date.now() - 5 * 60 * 1000).toISOString(); // 5 min ago
    const rule = makeRule({ last_analysis_at: recentAnalysis });
    const alert = makeAlert();

    await service.onAlertFired(alert as Alert, rule);

    expect(deps.sendCommand).not.toHaveBeenCalled();
    expect(deps.logger.info).toHaveBeenCalled();
  });

  it('should send to specific agent_id from alert even if rule.agent_id is null', async () => {
    const deps = makeDeps();
    const service = new AlertAnalysisService(deps);
    const rule = makeRule({ agent_id: null });
    const alert = makeAlert({ agent_id: 'specific-agent' });

    await service.onAlertFired(alert as Alert, rule);

    expect(deps.sendCommand).toHaveBeenCalledWith(
      expect.objectContaining({ agent_id: 'specific-agent' }),
    );
  });

  it('should not crash when sendCommand fails (agent offline)', async () => {
    const deps = makeDeps({
      sendCommand: vi.fn().mockRejectedValue(new Error('Agent offline')),
    });
    const service = new AlertAnalysisService(deps);
    const rule = makeRule();
    const alert = makeAlert();

    await expect(service.onAlertFired(alert as Alert, rule)).resolves.not.toThrow();
    expect(deps.logger.warn).toHaveBeenCalled();
  });
});
