import os from 'node:os';
import type { MetricSample } from '@it-agents/shared';
import { BaseCollector } from './base-collector.js';

interface CollectorContext {
  agentId: string;
  tenantId: string;
}

interface CpuTimes {
  user: number;
  nice: number;
  sys: number;
  idle: number;
  irq: number;
}

function sumTimes(times: CpuTimes): { idle: number; total: number } {
  const total = times.user + times.nice + times.sys + times.idle + times.irq;
  return { idle: times.idle, total };
}

export class CpuCollector extends BaseCollector {
  readonly id = 'cpu';
  readonly name = 'CPU Collector';
  readonly level = 'native' as const;

  private prevSnapshot: Array<{ idle: number; total: number }> | null = null;
  private readonly ctx: CollectorContext;

  constructor(ctx: CollectorContext) {
    super();
    this.ctx = ctx;
  }

  protected async collectImpl(): Promise<MetricSample[]> {
    const timestamp = new Date().toISOString();
    const cpus = os.cpus();
    const currentSnapshot = cpus.map((c) => sumTimes(c.times));

    let usagePercent = 0;
    if (this.prevSnapshot && this.prevSnapshot.length === currentSnapshot.length) {
      let totalIdleDelta = 0;
      let totalDelta = 0;
      for (let i = 0; i < currentSnapshot.length; i++) {
        const idleDelta = currentSnapshot[i].idle - this.prevSnapshot[i].idle;
        const delta = currentSnapshot[i].total - this.prevSnapshot[i].total;
        totalIdleDelta += idleDelta;
        totalDelta += delta;
      }
      usagePercent = totalDelta > 0 ? (1 - totalIdleDelta / totalDelta) * 100 : 0;
      usagePercent = Math.max(0, Math.min(100, usagePercent));
    }

    this.prevSnapshot = currentSnapshot;

    const [load1, load5, load15] = os.loadavg();

    const base = {
      timestamp,
      agent_id: this.ctx.agentId,
      tenant_id: this.ctx.tenantId,
      source: 'native' as const,
    };

    return [
      { ...base, name: 'cpu.usage_percent', value: usagePercent, unit: 'percent' },
      { ...base, name: 'cpu.load_avg_1m', value: load1, unit: 'load' },
      { ...base, name: 'cpu.load_avg_5m', value: load5, unit: 'load' },
      { ...base, name: 'cpu.load_avg_15m', value: load15, unit: 'load' },
    ];
  }
}
