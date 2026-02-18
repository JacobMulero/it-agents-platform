import type { MetricSample } from '@it-agents/shared';

export interface IMetricCollector {
  readonly id: string;
  readonly name: string;
  enabled: boolean;
  readonly level: 'native' | 'ai' | 'custom';
  collect(): Promise<MetricSample[]>;
  setEnabled(enabled: boolean): void;
}

export interface CollectorRegistry {
  register(id: string, collector: IMetricCollector): void;
  unregister(id: string): void;
  getCollector(id: string): IMetricCollector | undefined;
  getEnabled(): IMetricCollector[];
  getAll(): IMetricCollector[];
}
