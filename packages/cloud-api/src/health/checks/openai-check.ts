import type { HealthCheck, CheckResult } from '../health-check-service.js';

export interface OpenAICheckDeps {
  endpoint: string;
  apiKey: string;
  fetch?: typeof globalThis.fetch;
  timeoutMs?: number;
}

export class OpenAICheck implements HealthCheck {
  private endpoint: string;
  private apiKey: string;
  private fetchFn: typeof globalThis.fetch;
  private timeoutMs: number;

  constructor(deps: OpenAICheckDeps) {
    this.endpoint = deps.endpoint.replace(/\/$/, '');
    this.apiKey = deps.apiKey;
    this.fetchFn = deps.fetch ?? globalThis.fetch;
    this.timeoutMs = deps.timeoutMs ?? 5000;
  }

  async execute(): Promise<CheckResult> {
    const start = Date.now();
    try {
      const url = `${this.endpoint}/openai/models?api-version=2024-10-21`;
      await Promise.race([
        this.fetchFn(url, {
          headers: { 'api-key': this.apiKey },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('Health check timeout')), this.timeoutMs),
        ),
      ]);

      return {
        name: 'openai',
        status: 'healthy',
        latency_ms: Date.now() - start,
      };
    } catch (err: any) {
      return {
        name: 'openai',
        status: 'unhealthy',
        latency_ms: Date.now() - start,
        error: err.message,
      };
    }
  }
}
