import type { MetricSample, MetricsBatch } from '@it-agents/shared';
import type { TypedSender } from '../service-bus/sender.js';
import type { IMetricCollector } from './types.js';
import type { MetricsBuffer } from './metrics-buffer.js';
import { ConnectionStateMachine, ConnectionState } from '../reconnection/connection-state-machine.js';

interface MetricsCollectorServiceConfig {
  level1_interval_ms?: number;
  level2_interval_ms?: number;
}

interface CustomCollectorEntry {
  collector: IMetricCollector;
  interval_ms: number;
}

interface MetricsCollectorServiceDeps {
  sender: TypedSender<MetricsBatch>;
  buffer: MetricsBuffer;
  stateMachine: ConnectionStateMachine;
  level1Collectors?: IMetricCollector[];
  level2Collector?: IMetricCollector;
  customCollectors?: CustomCollectorEntry[];
}

export class MetricsCollectorService {
  private readonly config: Required<MetricsCollectorServiceConfig>;
  private readonly deps: MetricsCollectorServiceDeps;
  private readonly collectorMap = new Map<string, IMetricCollector>();
  private readonly timers: ReturnType<typeof setInterval>[] = [];
  private readonly stateHandler: (e: { to: ConnectionState }) => void;
  private running = false;

  constructor(config: MetricsCollectorServiceConfig, deps: MetricsCollectorServiceDeps) {
    this.config = {
      level1_interval_ms: config.level1_interval_ms ?? 30000,
      level2_interval_ms: config.level2_interval_ms ?? 120000,
    };
    this.deps = deps;

    // Register collectors in the map
    for (const c of deps.level1Collectors ?? []) {
      this.collectorMap.set(c.id, c);
    }
    if (deps.level2Collector) {
      this.collectorMap.set(deps.level2Collector.id, deps.level2Collector);
    }
    for (const entry of deps.customCollectors ?? []) {
      this.collectorMap.set(entry.collector.id, entry.collector);
    }

    this.stateHandler = async ({ to }) => {
      if (to === ConnectionState.Connected) {
        await this.flushBuffer();
      }
    };
  }

  start(): void {
    if (this.running) return;
    this.running = true;

    // Level 1 timer
    const level1Collectors = this.deps.level1Collectors ?? [];
    if (level1Collectors.length > 0) {
      const t = setInterval(async () => {
        await this.runCollectors(level1Collectors.filter(c => c.enabled));
      }, this.config.level1_interval_ms);
      this.timers.push(t);
    }

    // Level 2 timer
    if (this.deps.level2Collector) {
      const l2 = this.deps.level2Collector;
      const t = setInterval(async () => {
        if (l2.enabled) {
          await this.runCollectors([l2]);
        }
      }, this.config.level2_interval_ms);
      this.timers.push(t);
    }

    // Custom collector timers
    for (const entry of this.deps.customCollectors ?? []) {
      const t = setInterval(async () => {
        if (entry.collector.enabled) {
          await this.runCollectors([entry.collector]);
        }
      }, entry.interval_ms);
      this.timers.push(t);
    }

    // Listen for reconnection events
    this.deps.stateMachine.on('stateChanged', this.stateHandler);
  }

  async shutdown(): Promise<void> {
    this.running = false;
    for (const t of this.timers) {
      clearInterval(t);
    }
    this.timers.length = 0;
    this.deps.stateMachine.off('stateChanged', this.stateHandler);
  }

  setCollectorEnabled(id: string, enabled: boolean): void {
    const collector = this.collectorMap.get(id);
    if (collector) {
      collector.enabled = enabled;
      collector.setEnabled(enabled);
    }
  }

  private async runCollectors(collectors: IMetricCollector[]): Promise<void> {
    if (collectors.length === 0) return;

    const allSamples: MetricSample[] = [];
    for (const c of collectors) {
      try {
        const samples = await c.collect();
        allSamples.push(...samples);
      } catch {
        // individual collector errors are handled inside collect()
      }
    }

    if (allSamples.length === 0) return;

    await this.dispatchSamples(allSamples);
  }

  private async dispatchSamples(samples: MetricSample[]): Promise<void> {
    const isConnected = this.deps.stateMachine.state === ConnectionState.Connected;
    if (isConnected) {
      const batch: MetricsBatch = {
        agent_id: samples[0].agent_id,
        tenant_id: samples[0].tenant_id,
        collected_at: new Date().toISOString(),
        samples,
      };
      await this.deps.sender.send(batch);
    } else {
      await this.deps.buffer.add(samples);
    }
  }

  private async flushBuffer(): Promise<void> {
    const flushed = await this.deps.buffer.flush();
    if (flushed.length === 0) return;
    const batch: MetricsBatch = {
      agent_id: flushed[0].agent_id,
      tenant_id: flushed[0].tenant_id,
      collected_at: new Date().toISOString(),
      samples: flushed,
    };
    await this.deps.sender.send(batch);
  }
}
