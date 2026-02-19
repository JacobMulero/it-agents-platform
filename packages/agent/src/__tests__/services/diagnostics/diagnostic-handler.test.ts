import { describe, it, expect, vi } from 'vitest';
import { DiagnosticHandler } from '../../../services/diagnostics/diagnostic-handler.js';
import type { DiagnosticHandlerDeps } from '../../../services/diagnostics/diagnostic-handler.js';

const validLlmResponse = JSON.stringify({
  summary: 'System healthy',
  sections: [{ name: 'cpu', title: 'CPU', status: 'healthy', data: { usage: 25 }, narrative: 'Normal' }],
  anomalies: [],
  recommendations: [],
});

function createDeps(overrides: Partial<DiagnosticHandlerDeps> = {}): DiagnosticHandlerDeps {
  return {
    executePrompt: vi.fn().mockResolvedValue(validLlmResponse),
    sendResponse: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('agent diagnostic-handler', () => {
  it('should invoke prompt builder with request params and execute prompt', async () => {
    const deps = createDeps();
    const handler = new DiagnosticHandler(deps);

    await handler.handle({
      correlation_id: 'corr-1',
      agent_id: 'agent-1',
      context_hint: 'servidor lento',
    });

    expect(deps.executePrompt).toHaveBeenCalledWith(
      expect.stringContaining('diagnostico completo'),
    );
    expect(deps.executePrompt).toHaveBeenCalledWith(
      expect.stringContaining('servidor lento'),
    );
  });

  it('should send response via service bus with same correlation_id', async () => {
    const deps = createDeps();
    const handler = new DiagnosticHandler(deps);

    await handler.handle({
      correlation_id: 'corr-1',
      agent_id: 'agent-1',
    });

    expect(deps.sendResponse).toHaveBeenCalledWith(
      'corr-1',
      expect.objectContaining({
        agent_id: 'agent-1',
        partial: false,
        summary: 'System healthy',
      }),
    );
  });

  it('should skip handling if correlation_id is empty', async () => {
    const deps = createDeps();
    const handler = new DiagnosticHandler(deps);

    await handler.handle({
      correlation_id: '',
      agent_id: 'agent-1',
    });

    expect(deps.executePrompt).not.toHaveBeenCalled();
    expect(deps.sendResponse).not.toHaveBeenCalled();
    expect(deps.logger.warn).toHaveBeenCalled();
  });

  it('should return partial report on executePrompt timeout/error', async () => {
    const deps = createDeps({
      executePrompt: vi.fn().mockRejectedValue(new Error('timeout')),
    });
    const handler = new DiagnosticHandler(deps);

    await handler.handle({
      correlation_id: 'corr-1',
      agent_id: 'agent-1',
    });

    expect(deps.sendResponse).toHaveBeenCalledWith(
      'corr-1',
      expect.objectContaining({
        partial: true,
        error: expect.stringContaining('timeout'),
      }),
    );
  });

  it('should include metadata in report: duration_ms, model_used, prompt_used', async () => {
    const deps = createDeps();
    const handler = new DiagnosticHandler(deps);

    await handler.handle({
      correlation_id: 'corr-1',
      agent_id: 'agent-1',
    });

    expect(deps.sendResponse).toHaveBeenCalledWith(
      'corr-1',
      expect.objectContaining({
        agent_id: 'agent-1',
        duration_ms: expect.any(Number),
        model_used: expect.any(String),
        prompt_used: expect.stringContaining('diagnostico'),
      }),
    );
  });
});
