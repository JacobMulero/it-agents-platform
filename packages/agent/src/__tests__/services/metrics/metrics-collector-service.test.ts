import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MetricsCollectorService } from '../../../services/metrics/metrics-collector-service.js';
import { ConnectionStateMachine, ConnectionState } from '../../../services/reconnection/connection-state-machine.js';
import type { MetricSample, MetricsBatch } from '@it-agents/shared';
import type { TypedSender } from '../../../services/service-bus/sender.js';
import type { IMetricCollector } from '../../../services/metrics/types.js';

function makeSample(name: string): MetricSample {
  return {
    name,
    value: 1,
    unit: 'test',
    timestamp: new Date().toISOString(),
    agent_id: 'agent-1',
    tenant_id: 'tenant-1',
    source: 'native',
  };
}

function makeCollector(id: string, samples: MetricSample[]): IMetricCollector {
  return {
    id,
    name: id,
    level: 'native',
    enabled: true,
    collect: vi.fn().mockResolvedValue(samples),
    setEnabled: vi.fn(),
  };
}

function makeSender(): TypedSender<MetricsBatch> {
  return { send: vi.fn().mockResolvedValue(undefined) };
}

function makeBuffer() {
  const stored: MetricSample[][] = [];
  return {
    add: vi.fn().mockImplementation(async (samples: MetricSample[]) => { stored.push(samples); }),
    flush: vi.fn().mockResolvedValue([makeSample('buffered.metric')]),
    _stored: stored,
  };
}

describe('MetricsCollectorService', () => {
  let stateMachine: ConnectionStateMachine;

  beforeEach(() => {
    stateMachine = new ConnectionStateMachine();
    vi.useFakeTimers();
  });

  afterEach(async () => {
    vi.useRealTimers();
  });

  it('should register level1 and level2 collectors on init', () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const batch = makeCollector('ai-batch', [makeSample('disk.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu], level2Collector: batch },
    );
    svc.start();
    // Just verifying it starts without throwing
    expect(svc).toBeDefined();
  });

  it('should execute level1 collectors after 30s tick', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    // transition to connected first
    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();

    await vi.advanceTimersByTimeAsync(30000);
    expect(cpu.collect).toHaveBeenCalled();
    await svc.shutdown();
  });

  it('should send metrics via sender when connected', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();

    await vi.advanceTimersByTimeAsync(30000);
    expect(sender.send).toHaveBeenCalled();
    expect(buffer.add).not.toHaveBeenCalled();
    await svc.shutdown();
  });

  it('should store metrics in buffer when disconnected', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();
    // stateMachine starts as Disconnected by default

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();

    await vi.advanceTimersByTimeAsync(30000);
    expect(buffer.add).toHaveBeenCalled();
    expect(sender.send).not.toHaveBeenCalled();
    await svc.shutdown();
  });

  it('should flush buffer and send via sender when connection is restored', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();

    // Trigger reconnection (sends stateChanged → Connected event)
    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    // Give event handlers a chance to run
    await vi.advanceTimersByTimeAsync(10);
    expect(buffer.flush).toHaveBeenCalled();
    await svc.shutdown();
  });

  it('should cancel all timers and not collect after shutdown', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();
    await svc.shutdown();

    const callsBefore = (cpu.collect as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(60000);
    const callsAfter = (cpu.collect as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(callsAfter).toBe(callsBefore); // no new calls after shutdown
  });

  it('should stop collecting from a disabled collector in the next cycle', async () => {
    const cpu = makeCollector('cpu', [makeSample('cpu.usage_percent')]);
    const sender = makeSender();
    const buffer = makeBuffer();

    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [cpu] },
    );
    svc.start();

    await vi.advanceTimersByTimeAsync(30000);
    const callsFirstCycle = (cpu.collect as ReturnType<typeof vi.fn>).mock.calls.length;

    svc.setCollectorEnabled('cpu', false);
    await vi.advanceTimersByTimeAsync(30000);
    const callsSecondCycle = (cpu.collect as ReturnType<typeof vi.fn>).mock.calls.length;

    expect(callsSecondCycle).toBe(callsFirstCycle); // no additional calls
    await svc.shutdown();
  });

  it('should register custom collectors with their own interval', async () => {
    const sender = makeSender();
    const buffer = makeBuffer();
    const custom = makeCollector('custom.k8s', [makeSample('custom.k8s')]);
    // override level to custom
    (custom as IMetricCollector & { level: string }).level = 'custom';

    stateMachine.transition(ConnectionState.Reconnecting);
    stateMachine.transition(ConnectionState.Connected);

    const svc = new MetricsCollectorService(
      { level1_interval_ms: 30000, level2_interval_ms: 120000 },
      { sender, buffer, stateMachine, level1Collectors: [], customCollectors: [{ collector: custom, interval_ms: 60000 }] },
    );
    svc.start();

    await vi.advanceTimersByTimeAsync(60000);
    expect(custom.collect).toHaveBeenCalled();
    await svc.shutdown();
  });
});
