import type { CollectorRegistry, IMetricCollector } from '../types.js';

export { BaseCollector } from './base-collector.js';
export { CpuCollector } from './cpu-collector.js';
export { MemoryCollector } from './memory-collector.js';
export { AiBatchCollector } from './ai-batch-collector.js';
export type { IAiBatchCollectorClient, AiBatchCollectorConfig } from './ai-batch-collector.js';
export { CustomPromptCollector } from './custom-prompt-collector.js';

export function createCollectorRegistry(): CollectorRegistry {
  const collectors = new Map<string, IMetricCollector>();

  return {
    register(id: string, collector: IMetricCollector): void {
      collectors.set(id, collector);
    },
    unregister(id: string): void {
      collectors.delete(id);
    },
    getCollector(id: string): IMetricCollector | undefined {
      return collectors.get(id);
    },
    getEnabled(): IMetricCollector[] {
      return [...collectors.values()].filter(c => c.enabled);
    },
    getAll(): IMetricCollector[] {
      return [...collectors.values()];
    },
  };
}
