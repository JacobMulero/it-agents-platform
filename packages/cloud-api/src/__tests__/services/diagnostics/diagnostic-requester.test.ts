import { describe, it, expect, vi } from 'vitest';
import { DiagnosticRequester } from '../../../services/diagnostics/diagnostic-requester.js';
import type { DiagnosticRequesterDeps } from '../../../services/diagnostics/diagnostic-requester.js';
import type { DiagnosticReport } from '@it-agents/shared';

const sampleReport: DiagnosticReport = {
  agent_id: 'agent-1',
  timestamp: '2026-02-19T00:00:00Z',
  duration_ms: 5000,
  model_used: 'claude-sonnet',
  summary: 'System healthy',
  sections: [],
  anomalies: [],
  recommendations: [],
  prompt_used: 'test prompt',
  partial: false,
};

function createDeps(overrides: Partial<DiagnosticRequesterDeps> = {}): DiagnosticRequesterDeps {
  return {
    getAgentStatus: vi.fn().mockResolvedValue('online'),
    getCustomPrompt: vi.fn().mockResolvedValue(null),
    sendDiagnosticRequest: vi.fn().mockResolvedValue(undefined),
    waitForResponse: vi.fn().mockResolvedValue(sampleReport),
    enrichWithHistory: vi.fn().mockImplementation(async (report) => report),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('diagnostic-requester', () => {
  it('should send request and return enriched report when agent is online', async () => {
    const deps = createDeps();
    const requester = new DiagnosticRequester(deps);
    const result = await requester.requestDiagnostic('tenant-1', 'agent-1');

    expect(result.status).toBe('success');
    expect(result.report).toBeDefined();
    expect(deps.sendDiagnosticRequest).toHaveBeenCalledWith(
      expect.objectContaining({ agent_id: 'agent-1' }),
    );
    expect(deps.enrichWithHistory).toHaveBeenCalled();
  });

  it('should return error immediately if agent is offline', async () => {
    const deps = createDeps({
      getAgentStatus: vi.fn().mockResolvedValue('offline'),
    });
    const requester = new DiagnosticRequester(deps);
    const result = await requester.requestDiagnostic('tenant-1', 'agent-1');

    expect(result.status).toBe('agent_offline');
    expect(deps.sendDiagnosticRequest).not.toHaveBeenCalled();
  });

  it('should return timeout when agent does not respond in time', async () => {
    const deps = createDeps({
      waitForResponse: vi.fn().mockResolvedValue(null),
    });
    const requester = new DiagnosticRequester(deps);
    const result = await requester.requestDiagnostic('tenant-1', 'agent-1');

    expect(result.status).toBe('timeout');
  });

  it('should include context_hint in request when provided', async () => {
    const deps = createDeps();
    const requester = new DiagnosticRequester(deps);
    await requester.requestDiagnostic('tenant-1', 'agent-1', {
      contextHint: 'servidor lento',
    });

    expect(deps.sendDiagnosticRequest).toHaveBeenCalledWith(
      expect.objectContaining({ context_hint: 'servidor lento' }),
    );
  });

  it('should include custom_prompt from tenant config', async () => {
    const deps = createDeps({
      getCustomPrompt: vi.fn().mockResolvedValue('Revisa Docker'),
    });
    const requester = new DiagnosticRequester(deps);
    await requester.requestDiagnostic('tenant-1', 'agent-1');

    expect(deps.sendDiagnosticRequest).toHaveBeenCalledWith(
      expect.objectContaining({ custom_prompt: 'Revisa Docker' }),
    );
  });
});
