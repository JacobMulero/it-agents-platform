import os from 'node:os';
import type { MetricSample } from '@it-agents/shared';
import { BaseCollector } from './base-collector.js';

interface CollectorContext {
  agentId: string;
  tenantId: string;
}

export class MemoryCollector extends BaseCollector {
  readonly id = 'memory';
  readonly name = 'Memory Collector';
  readonly level = 'native' as const;

  private readonly ctx: CollectorContext;

  constructor(ctx: CollectorContext) {
    super();
    this.ctx = ctx;
  }

  protected async collectImpl(): Promise<MetricSample[]> {
    const timestamp = new Date().toISOString();
    const totalBytes = os.totalmem();
    const freeBytes = os.freemem();
    const usedBytes = totalBytes - freeBytes;
    const usagePercent = (usedBytes / totalBytes) * 100;

    const base = {
      timestamp,
      agent_id: this.ctx.agentId,
      tenant_id: this.ctx.tenantId,
      source: 'native' as const,
    };

    return [
      { ...base, name: 'memory.total_bytes', value: totalBytes, unit: 'bytes' },
      { ...base, name: 'memory.free_bytes', value: freeBytes, unit: 'bytes' },
      { ...base, name: 'memory.used_bytes', value: usedBytes, unit: 'bytes' },
      { ...base, name: 'memory.usage_percent', value: usagePercent, unit: 'percent' },
    ];
  }
}
