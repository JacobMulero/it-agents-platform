import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  AlertEvaluationJob,
  type EvaluationJobDeps,
} from '../../../services/alerts/alert-evaluation-job.js';

function makeRule(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rule-1',
    tenant_id: 'tenant-1',
    agent_id: 'agent-1',
    name: 'High CPU',
    metric_name: 'cpu.usage_percent',
    type: 'threshold' as const,
    condition: { type: 'threshold' as const, operator: '>' as const, value: 90 },
    duration_seconds: 300,
    severity: 'critical' as const,
    enabled: true,
    auto_analyze: false,
    analysis_prompt: null,
    last_analysis_at: null,
    remediation_runbook_id: null,
    remediation_policy: 'notify-only' as const,
    remediation_cooldown_minutes: 30,
    created_at: '2026-02-18T00:00:00Z',
    updated_at: '2026-02-18T00:00:00Z',
    ...overrides,
  };
}

function makeDeps(overrides: Partial<EvaluationJobDeps> = {}): EvaluationJobDeps {
  return {
    listEnabledRules: vi.fn().mockResolvedValue([]),
    queryMetrics: vi.fn().mockResolvedValue([]),
    findActiveAlert: vi.fn().mockResolvedValue(null),
    createAlert: vi.fn().mockResolvedValue({ id: 'alert-1', status: 'active' }),
    resolveAlert: vi.fn().mockResolvedValue({ id: 'alert-1', status: 'resolved' }),
    emitAlertFired: vi.fn(),
    correlateIncidents: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('AlertEvaluationJob', () => {
  it('should create alert when threshold rule condition is met', async () => {
    const rule = makeRule();
    const now = Date.now();
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockResolvedValue([rule]),
      queryMetrics: vi.fn().mockResolvedValue([
        { value: 92, timestamp: new Date(now - 60000).toISOString() },
        { value: 95, timestamp: new Date(now - 30000).toISOString() },
        { value: 93, timestamp: new Date(now).toISOString() },
      ]),
    });

    const job = new AlertEvaluationJob(deps);
    await job.evaluate();

    expect(deps.createAlert).toHaveBeenCalledTimes(1);
    expect(deps.emitAlertFired).toHaveBeenCalledTimes(1);
  });

  it('should resolve alert when condition is no longer met', async () => {
    const rule = makeRule();
    const activeAlert = { id: 'alert-1', status: 'active', rule_id: 'rule-1', agent_id: 'agent-1' };
    const now = Date.now();
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockResolvedValue([rule]),
      queryMetrics: vi.fn().mockResolvedValue([
        { value: 50, timestamp: new Date(now - 30000).toISOString() },
        { value: 60, timestamp: new Date(now).toISOString() },
      ]),
      findActiveAlert: vi.fn().mockResolvedValue(activeAlert),
    });

    const job = new AlertEvaluationJob(deps);
    await job.evaluate();

    expect(deps.resolveAlert).toHaveBeenCalledWith(activeAlert.id, undefined);
    expect(deps.createAlert).not.toHaveBeenCalled();
  });

  it('should not create duplicate alert when one is already active', async () => {
    const rule = makeRule();
    const activeAlert = { id: 'alert-1', status: 'active' };
    const now = Date.now();
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockResolvedValue([rule]),
      queryMetrics: vi.fn().mockResolvedValue([
        { value: 95, timestamp: new Date(now).toISOString() },
      ]),
      findActiveAlert: vi.fn().mockResolvedValue(activeAlert),
    });

    const job = new AlertEvaluationJob(deps);
    await job.evaluate();

    expect(deps.createAlert).not.toHaveBeenCalled();
  });

  it('should handle errors without crashing', async () => {
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockRejectedValue(new Error('DB error')),
    });

    const job = new AlertEvaluationJob(deps);
    await expect(job.evaluate()).resolves.not.toThrow();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('should emit alert.fired event when new alert is created', async () => {
    const rule = makeRule({ auto_analyze: true });
    const now = Date.now();
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockResolvedValue([rule]),
      queryMetrics: vi.fn().mockResolvedValue([
        { value: 95, timestamp: new Date(now).toISOString() },
      ]),
      createAlert: vi.fn().mockResolvedValue({ id: 'alert-1', status: 'active', agent_id: 'agent-1' }),
    });

    const job = new AlertEvaluationJob(deps);
    await job.evaluate();

    expect(deps.emitAlertFired).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'alert-1' }),
      rule,
    );
  });

  it('should run correlation after evaluation cycle', async () => {
    const rule = makeRule();
    const deps = makeDeps({
      listEnabledRules: vi.fn().mockResolvedValue([rule]),
    });

    const job = new AlertEvaluationJob(deps);
    await job.evaluate();

    expect(deps.correlateIncidents).toHaveBeenCalledWith(rule.tenant_id);
  });
});
