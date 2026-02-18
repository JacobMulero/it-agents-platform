import { describe, it, expect, vi } from 'vitest';
import {
  AlertAnalysisHandler,
  type AnalysisHandlerDeps,
} from '../../../services/alerts/alert-analysis-handler.js';

function makeDeps(overrides: Partial<AnalysisHandlerDeps> = {}): AnalysisHandlerDeps {
  return {
    updateAlertAnalysis: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('AlertAnalysisHandler', () => {
  it('should update alert with analysis result on success', async () => {
    const deps = makeDeps();
    const handler = new AlertAnalysisHandler(deps);

    await handler.handleCommandResult({
      command_id: 'cmd-1',
      source: 'alert_analysis',
      alert_id: 'alert-1',
      tenant_id: 'tenant-1',
      status: 'success',
      output: 'CPU spike caused by runaway process PID 1234',
    });

    expect(deps.updateAlertAnalysis).toHaveBeenCalledWith(
      'alert-1',
      'tenant-1',
      'CPU spike caused by runaway process PID 1234',
    );
  });

  it('should log warning on failed command result', async () => {
    const deps = makeDeps();
    const handler = new AlertAnalysisHandler(deps);

    await handler.handleCommandResult({
      command_id: 'cmd-2',
      source: 'alert_analysis',
      alert_id: 'alert-2',
      tenant_id: 'tenant-1',
      status: 'failed',
      output: 'Agent timed out',
    });

    expect(deps.updateAlertAnalysis).not.toHaveBeenCalled();
    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('should ignore results from other sources', async () => {
    const deps = makeDeps();
    const handler = new AlertAnalysisHandler(deps);

    await handler.handleCommandResult({
      command_id: 'cmd-3',
      source: 'manual',
      alert_id: 'alert-3',
      tenant_id: 'tenant-1',
      status: 'success',
      output: 'Some output',
    });

    expect(deps.updateAlertAnalysis).not.toHaveBeenCalled();
  });

  it('should not crash when updateAlertAnalysis fails', async () => {
    const deps = makeDeps({
      updateAlertAnalysis: vi.fn().mockRejectedValue(new Error('DB error')),
    });
    const handler = new AlertAnalysisHandler(deps);

    await expect(
      handler.handleCommandResult({
        command_id: 'cmd-4',
        source: 'alert_analysis',
        alert_id: 'alert-4',
        tenant_id: 'tenant-1',
        status: 'success',
        output: 'Analysis result',
      }),
    ).resolves.not.toThrow();
    expect(deps.logger.error).toHaveBeenCalled();
  });
});
