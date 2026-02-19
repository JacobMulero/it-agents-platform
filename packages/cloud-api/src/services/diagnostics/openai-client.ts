import type { DiagnosticResult, DiagnosticResponse } from '@it-agents/shared';

export interface OpenAICallResult {
  status: 'success' | 'timeout' | 'rate_limited' | 'refused' | 'error';
  content: string | null;
  refusal?: string;
  tokensUsed: number;
  latencyMs: number;
}

export interface DiagnosticsClientDeps {
  callOpenAI: (systemPrompt: string, userPrompt: string) => Promise<OpenAICallResult>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class DiagnosticsClient {
  constructor(private readonly deps: DiagnosticsClientDeps) {}

  async diagnose(input: { systemPrompt: string; userPrompt: string }): Promise<DiagnosticResponse> {
    const result = await this.deps.callOpenAI(input.systemPrompt, input.userPrompt);

    if (result.status === 'timeout') {
      this.deps.logger.warn('OpenAI call timed out', { latencyMs: result.latencyMs });
      return { status: 'unavailable', reason: 'timeout' };
    }

    if (result.status === 'refused') {
      this.deps.logger.warn('OpenAI refused request', { refusal: result.refusal });
      return { status: 'refused', reason: result.refusal ?? 'Model refused to respond' };
    }

    if (result.status === 'rate_limited') {
      this.deps.logger.warn('OpenAI rate limited');
      return { status: 'unavailable', reason: 'rate_limited' };
    }

    if (result.status !== 'success' || !result.content) {
      return { status: 'error', reason: 'Unexpected response status' };
    }

    try {
      const parsed = JSON.parse(result.content) as DiagnosticResult;
      return {
        status: 'success',
        result: parsed,
        tokens_used: result.tokensUsed,
        latency_ms: result.latencyMs,
      };
    } catch {
      this.deps.logger.error('Failed to parse OpenAI response', { content: result.content });
      return { status: 'error', reason: 'Invalid JSON response' };
    }
  }
}
