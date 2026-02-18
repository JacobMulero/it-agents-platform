import type { MetricSample } from '@it-agents/shared';
import { BaseCollector } from './base-collector.js';
import { buildBatchPrompt } from '../prompt-builder.js';
import { parseResponse } from '../response-parser.js';

interface CollectorContext {
  agentId: string;
  tenantId: string;
}

export interface IAiBatchCollectorClient {
  session: {
    create(opts: { body: { title: string } }): Promise<{ id: string }>;
    prompt(opts: {
      path: { id: string };
      body: { parts: Array<{ type: 'text'; text: string }> };
    }): Promise<{ output?: string }>;
  };
}

export interface AiBatchCollectorConfig {
  categories: string[];
  timeout_ms?: number;
  model?: string;
}

type DiskEntry = { path: string; total_bytes: number; used_bytes: number; free_bytes: number; percent_used: number; anomalies?: string[] };
type ServiceEntry = { name: string; status: string; pid?: number; anomalies?: string[] };
type NetworkInterface = { name: string; bytes_in?: number; bytes_out?: number; errors_in?: number; errors_out?: number };

function convertToSamples(
  data: Record<string, unknown>,
  categories: string[],
  base: Pick<MetricSample, 'timestamp' | 'agent_id' | 'tenant_id' | 'source'>,
  warnMissing: (cat: string) => void,
): MetricSample[] {
  const samples: MetricSample[] = [];

  for (const cat of categories) {
    if (!(cat in data)) {
      warnMissing(cat);
      continue;
    }
    const catData = data[cat] as Record<string, unknown>;

    if (cat === 'disk' && Array.isArray(catData['disks'])) {
      for (const d of catData['disks'] as DiskEntry[]) {
        const tags = { path: d.path };
        samples.push({ ...base, name: 'disk.total_bytes', value: d.total_bytes, unit: 'bytes', tags });
        samples.push({ ...base, name: 'disk.used_bytes', value: d.used_bytes, unit: 'bytes', tags });
        samples.push({ ...base, name: 'disk.free_bytes', value: d.free_bytes, unit: 'bytes', tags });
        samples.push({ ...base, name: 'disk.usage_percent', value: d.percent_used, unit: 'percent', tags });
        if (d.anomalies && d.anomalies.length > 0) {
          samples.push({ ...base, name: 'disk.anomalies', value: d.anomalies.length, unit: 'count', tags, anomalies: d.anomalies });
        }
      }
    }

    if (cat === 'services' && Array.isArray(catData['services'])) {
      for (const svc of catData['services'] as ServiceEntry[]) {
        const tags = { service: svc.name, status: svc.status };
        samples.push({ ...base, name: 'service.running', value: svc.status === 'running' ? 1 : 0, unit: 'bool', tags });
      }
    }

    if (cat === 'network') {
      const interfaces = catData['interfaces'] as NetworkInterface[] | undefined;
      if (Array.isArray(interfaces)) {
        for (const iface of interfaces) {
          const tags = { interface: iface.name };
          if (iface.bytes_in !== undefined) samples.push({ ...base, name: 'network.bytes_in', value: iface.bytes_in, unit: 'bytes', tags });
          if (iface.bytes_out !== undefined) samples.push({ ...base, name: 'network.bytes_out', value: iface.bytes_out, unit: 'bytes', tags });
        }
      }
    }
  }

  return samples;
}

export class AiBatchCollector extends BaseCollector {
  readonly id = 'ai-batch';
  readonly name = 'AI Batch Collector';
  readonly level = 'ai' as const;

  private readonly ctx: CollectorContext;
  private readonly client: IAiBatchCollectorClient;
  private readonly config: Required<Omit<AiBatchCollectorConfig, 'model'>> & { model?: string };

  constructor(ctx: CollectorContext, client: IAiBatchCollectorClient, config: AiBatchCollectorConfig) {
    super();
    this.ctx = ctx;
    this.client = client;
    this.config = {
      categories: config.categories,
      timeout_ms: config.timeout_ms ?? 30000,
      model: config.model,
    };
  }

  protected async collectImpl(): Promise<MetricSample[]> {
    const prompt = buildBatchPrompt(this.config.categories);
    const timestamp = new Date().toISOString();

    let output: string;
    try {
      const session = await this.client.session.create({ body: { title: 'metrics-batch' } });
      const promptPromise = this.client.session.prompt({
        path: { id: session.id },
        body: { parts: [{ type: 'text', text: prompt }] },
      });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`timeout after ${this.config.timeout_ms}ms`)), this.config.timeout_ms),
      );
      const result = await Promise.race([promptPromise, timeoutPromise]);
      output = result.output ?? '';
    } catch (err) {
      console.error(`[ai-batch-collector] error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }

    let parsed: unknown;
    try {
      parsed = parseResponse(output);
    } catch (err) {
      console.error(`[ai-batch-collector] parse error: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }

    const base: Pick<MetricSample, 'timestamp' | 'agent_id' | 'tenant_id' | 'source'> = {
      timestamp,
      agent_id: this.ctx.agentId,
      tenant_id: this.ctx.tenantId,
      source: 'ai',
    };

    return convertToSamples(
      parsed as Record<string, unknown>,
      this.config.categories,
      base,
      (cat) => console.warn(`[ai-batch-collector] missing category in response: ${cat}`),
    );
  }
}
