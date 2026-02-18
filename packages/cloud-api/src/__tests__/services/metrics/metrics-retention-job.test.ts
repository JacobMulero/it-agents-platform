import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MetricsRetentionJob,
  type RetentionJobDeps,
} from '../../../services/metrics/metrics-retention-job.js';

function makeDeps(overrides: Partial<RetentionJobDeps> = {}): RetentionJobDeps {
  return {
    dropOldPartitions: vi.fn().mockResolvedValue([]),
    createFuturePartitions: vi.fn().mockResolvedValue([]),
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
    ...overrides,
  };
}

describe('MetricsRetentionJob', () => {
  let deps: RetentionJobDeps;

  beforeEach(() => {
    deps = makeDeps();
  });

  it('should call dropOldPartitions and createFuturePartitions when run', async () => {
    const job = new MetricsRetentionJob(deps);

    await job.run();

    expect(deps.dropOldPartitions).toHaveBeenCalledTimes(1);
    expect(deps.createFuturePartitions).toHaveBeenCalledTimes(1);
  });

  it('should log how many partitions were dropped and created', async () => {
    deps.dropOldPartitions = vi.fn().mockResolvedValue(['agent_metrics_2026_01_01', 'agent_metrics_2026_01_08']);
    deps.createFuturePartitions = vi.fn().mockResolvedValue(['agent_metrics_2026_03_01']);
    const job = new MetricsRetentionJob(deps);

    await job.run();

    expect(deps.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ dropped: 2, created: 1 }),
      expect.any(String),
    );
  });

  it('should not throw when dropOldPartitions throws (idempotent)', async () => {
    deps.dropOldPartitions = vi.fn().mockRejectedValue(new Error('DB error'));
    const job = new MetricsRetentionJob(deps);

    await expect(job.run()).resolves.not.toThrow();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('should still create future partitions even if drop fails', async () => {
    deps.dropOldPartitions = vi.fn().mockRejectedValue(new Error('drop error'));
    const job = new MetricsRetentionJob(deps);

    await job.run();

    expect(deps.createFuturePartitions).toHaveBeenCalled();
  });

  it('should not throw when createFuturePartitions throws (idempotent)', async () => {
    deps.createFuturePartitions = vi.fn().mockRejectedValue(new Error('create error'));
    const job = new MetricsRetentionJob(deps);

    await expect(job.run()).resolves.not.toThrow();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('should schedule periodic runs when started and stop when stopped', async () => {
    vi.useFakeTimers();
    const job = new MetricsRetentionJob(deps, { intervalMs: 1000 });

    job.start();
    // Flush the initial setTimeout(0) run
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.dropOldPartitions).toHaveBeenCalledTimes(1);

    // Second run after interval
    await vi.advanceTimersByTimeAsync(1000);
    expect(deps.dropOldPartitions).toHaveBeenCalledTimes(2);

    job.stop();
    await vi.advanceTimersByTimeAsync(2000);
    // Should not have been called again after stop
    expect(deps.dropOldPartitions).toHaveBeenCalledTimes(2);

    vi.useRealTimers();
  });
});
