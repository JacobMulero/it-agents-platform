import type { MetricSample, CustomCollectorConfig } from '@it-agents/shared';
import { BaseCollector } from './base-collector.js';
import { buildCustomPrompt } from '../prompt-builder.js';
import { parseResponse, validateSchema } from '../response-parser.js';
import type { IAiBatchCollectorClient } from './ai-batch-collector.js';

interface CollectorContext {
  agentId: string;
  tenantId: string;
}

export class CustomPromptCollector extends BaseCollector {
  readonly id: string;
  readonly name: string;
  readonly level = 'custom' as const;

  private readonly ctx: CollectorContext;
  private readonly client: IAiBatchCollectorClient;
  private readonly config: CustomCollectorConfig;

  constructor(ctx: CollectorContext, client: IAiBatchCollectorClient, config: CustomCollectorConfig) {
    super();
    this.ctx = ctx;
    this.client = client;
    this.config = config;
    this.id = `custom.${config.name}`;
    this.name = `Custom Collector: ${config.name}`;
  }

  protected async collectImpl(): Promise<MetricSample[]> {
    const prompt = buildCustomPrompt(this.config);
    const timeout_ms = this.config.timeout_seconds * 1000;
    const timestamp = new Date().toISOString();

    let output: string;
    try {
      const session = await this.client.session.create({ body: { title: `custom.${this.config.name}` } });
      const promptPromise = this.client.session.prompt({
        path: { id: session.id },
        body: { parts: [{ type: 'text', text: prompt }] },
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`timeout after ${timeout_ms}ms`)), timeout_ms),
      );
      const result = await Promise.race([promptPromise, timeoutPromise]);
      output = result.output ?? '';
    } catch (err) {
      console.error(`[custom-collector:${this.config.name}] error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }

    let parsed: unknown;
    try {
      parsed = parseResponse(output);
    } catch (err) {
      console.error(`[custom-collector:${this.config.name}] parse error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }

    if (this.config.response_schema) {
      const { valid, errors } = validateSchema(parsed, this.config.response_schema);
      if (!valid) {
        console.warn(`[custom-collector:${this.config.name}] schema validation failed: ${errors.join('; ')}`);
        return [];
      }
    }

    const base = {
      timestamp,
      agent_id: this.ctx.agentId,
      tenant_id: this.ctx.tenantId,
      source: 'custom' as const,
    };

    // Store raw result as a single metric sample with serialized value
    const rawJson = JSON.stringify(parsed);
    return [
      {
        ...base,
        name: `custom.${this.config.name}`,
        value: 1,
        unit: 'json',
        tags: { raw: rawJson.slice(0, 256) },
      },
    ];
  }
}
