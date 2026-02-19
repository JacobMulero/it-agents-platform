import { describe, it, expect, vi } from 'vitest';
import { DiagnosticsClient } from '../../../services/diagnostics/openai-client.js';
import type { DiagnosticsClientDeps } from '../../../services/diagnostics/openai-client.js';

const validResponse = {
  root_cause: { summary: 'High CPU', details: 'Process consuming 98% CPU', confidence: 0.85 },
  recommended_actions: [
    { description: 'Kill process', command: 'kill -9 1234', risk_level: 'medium', expected_outcome: 'CPU drops', order: 1 },
  ],
  related_patterns: null,
  requires_immediate_action: true,
};

function createDeps(overrides: Partial<DiagnosticsClientDeps> = {}): DiagnosticsClientDeps {
  return {
    callOpenAI: vi.fn().mockResolvedValue({
      status: 'success',
      content: JSON.stringify(validResponse),
      tokensUsed: 150,
      latencyMs: 2000,
    }),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('diagnostics-client', () => {
  it('should return parsed DiagnosticResult on success', async () => {
    const deps = createDeps();
    const client = new DiagnosticsClient(deps);
    const result = await client.diagnose({
      systemPrompt: 'You are a diagnostic assistant.',
      userPrompt: 'CPU is at 98%.',
    });

    expect(result.status).toBe('success');
    expect(result.result?.root_cause.summary).toBe('High CPU');
    expect(result.tokens_used).toBe(150);
  });

  it('should return unavailable on timeout', async () => {
    const deps = createDeps({
      callOpenAI: vi.fn().mockResolvedValue({
        status: 'timeout',
        content: null,
        tokensUsed: 0,
        latencyMs: 30000,
      }),
    });
    const client = new DiagnosticsClient(deps);
    const result = await client.diagnose({
      systemPrompt: 'test',
      userPrompt: 'test',
    });

    expect(result.status).toBe('unavailable');
    expect(result.reason).toBe('timeout');
  });

  it('should return refused when model refuses', async () => {
    const deps = createDeps({
      callOpenAI: vi.fn().mockResolvedValue({
        status: 'refused',
        content: null,
        refusal: 'I cannot provide diagnostic advice for this scenario',
        tokensUsed: 10,
        latencyMs: 500,
      }),
    });
    const client = new DiagnosticsClient(deps);
    const result = await client.diagnose({
      systemPrompt: 'test',
      userPrompt: 'test',
    });

    expect(result.status).toBe('refused');
    expect(result.reason).toContain('cannot provide');
  });

  it('should return error on invalid JSON response', async () => {
    const deps = createDeps({
      callOpenAI: vi.fn().mockResolvedValue({
        status: 'success',
        content: 'not valid json',
        tokensUsed: 50,
        latencyMs: 1000,
      }),
    });
    const client = new DiagnosticsClient(deps);
    const result = await client.diagnose({
      systemPrompt: 'test',
      userPrompt: 'test',
    });

    expect(result.status).toBe('error');
  });
});
