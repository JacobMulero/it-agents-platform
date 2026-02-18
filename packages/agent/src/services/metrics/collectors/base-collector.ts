import type { MetricSample } from '@it-agents/shared';
import type { IMetricCollector } from '../types.js';

export abstract class BaseCollector implements IMetricCollector {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly level: 'native' | 'ai' | 'custom';
  enabled = true;

  async collect(): Promise<MetricSample[]> {
    try {
      return await this.collectImpl();
    } catch (err) {
      this.onError(err);
      return [];
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  protected abstract collectImpl(): Promise<MetricSample[]>;

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  protected onError(_err: unknown): void {
    // noop by default; subclasses can override to log
  }
}
