import { describe, it, expect, vi } from 'vitest';
import { DiagnosticOrchestrator } from '../../../services/diagnostics/diagnostic-orchestrator.js';
import type { DiagnosticOrchestratorDeps } from '../../../services/diagnostics/diagnostic-orchestrator.js';

function createDeps(overrides: Partial<DiagnosticOrchestratorDeps> = {}): DiagnosticOrchestratorDeps {
  return {
    createDiagnostic: vi.fn().mockResolvedValue({ id: 'diag-1', status: 'pending' }),
    updateDiagnosticStatus: vi.fn().mockResolvedValue(undefined),
    saveDiagnosticResult: vi.fn().mockResolvedValue(undefined),
    requestDiagnostic: vi.fn().mockResolvedValue({
      status: 'success',
      report: {
        agent_id: 'agent-1',
        summary: 'OK',
        sections: [],
        anomalies: [],
        recommendations: [{ description: 'Do X', command: 'echo x', risk_level: 'low', expected_outcome: 'Done', order: 1, priority: 'medium', action: 'test', rationale: 'test', requires_approval: false }],
        partial: false,
        timestamp: '2026-02-19T00:00:00Z',
        duration_ms: 5000,
        model_used: 'test',
        prompt_used: 'test',
      },
    }),
    saveActions: vi.fn().mockResolvedValue(undefined),
    hasActiveDiagnostic: vi.fn().mockResolvedValue(false),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('diagnostic-orchestrator', () => {
  it('should execute full diagnostic sequence: create -> request -> save', async () => {
    const deps = createDeps();
    const orch = new DiagnosticOrchestrator(deps);
    const result = await orch.run('tenant-1', 'agent-1');

    expect(result.status).toBe('success');
    expect(deps.createDiagnostic).toHaveBeenCalled();
    expect(deps.updateDiagnosticStatus).toHaveBeenCalledWith('diag-1', 'analyzing');
    expect(deps.requestDiagnostic).toHaveBeenCalled();
    expect(deps.saveDiagnosticResult).toHaveBeenCalled();
    expect(deps.saveActions).toHaveBeenCalled();
  });

  it('should reject if a diagnostic is already in progress', async () => {
    const deps = createDeps({
      hasActiveDiagnostic: vi.fn().mockResolvedValue(true),
    });
    const orch = new DiagnosticOrchestrator(deps);
    const result = await orch.run('tenant-1', 'agent-1');

    expect(result.status).toBe('conflict');
    expect(deps.createDiagnostic).not.toHaveBeenCalled();
  });

  it('should set status to failed when request fails', async () => {
    const deps = createDeps({
      requestDiagnostic: vi.fn().mockResolvedValue({ status: 'agent_offline', agent_id: 'agent-1' }),
    });
    const orch = new DiagnosticOrchestrator(deps);
    const result = await orch.run('tenant-1', 'agent-1');

    expect(result.status).toBe('failed');
    expect(deps.updateDiagnosticStatus).toHaveBeenCalledWith('diag-1', 'failed');
  });

  it('should set status to timeout when request times out', async () => {
    const deps = createDeps({
      requestDiagnostic: vi.fn().mockResolvedValue({ status: 'timeout', agent_id: 'agent-1' }),
    });
    const orch = new DiagnosticOrchestrator(deps);
    const result = await orch.run('tenant-1', 'agent-1');

    expect(result.status).toBe('timeout');
    expect(deps.updateDiagnosticStatus).toHaveBeenCalledWith('diag-1', 'timeout');
  });
});
