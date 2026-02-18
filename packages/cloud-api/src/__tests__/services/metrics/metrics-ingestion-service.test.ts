import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { MetricsBatch } from '@it-agents/shared';
import {
  MetricsIngestionService,
  type IngestionServiceDeps,
} from '../../../services/metrics/metrics-ingestion-service.js';

function makeValidBatch(agentId = 'agent-aaa', tenantId = 'tenant-bbb'): MetricsBatch {
  const now = new Date();
  return {
    agent_id: agentId,
    tenant_id: tenantId,
    collected_at: now.toISOString(),
    samples: [
      {
        name: 'cpu.usage_percent',
        value: 42.0,
        unit: 'percent',
        timestamp: now.toISOString(),
        agent_id: agentId,
        tenant_id: tenantId,
        source: 'native',
      },
    ],
  };
}

function makeDeps(overrides: Partial<IngestionServiceDeps> = {}): IngestionServiceDeps {
  return {
    validator: {
      validate: vi.fn().mockResolvedValue({ valid: true }),
    },
    repository: {
      bulkInsert: vi.fn().mockResolvedValue(undefined),
    },
    logger: {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    },
    ...overrides,
  };
}

describe('MetricsIngestionService', () => {
  let service: MetricsIngestionService;
  let deps: IngestionServiceDeps;

  beforeEach(() => {
    deps = makeDeps();
    service = new MetricsIngestionService(deps);
  });

  it('should call bulkInsert when batch is valid', async () => {
    const batch = makeValidBatch();

    await service.ingest(batch);

    expect(deps.validator.validate).toHaveBeenCalledWith(batch);
    expect(deps.repository.bulkInsert).toHaveBeenCalledWith(batch.tenant_id, expect.any(Array));
    expect(deps.logger.error).not.toHaveBeenCalled();
  });

  it('should log error and not insert when batch is invalid', async () => {
    deps.validator.validate = vi.fn().mockResolvedValue({ valid: false, reason: 'AGENT_NOT_FOUND' });
    service = new MetricsIngestionService(deps);
    const batch = makeValidBatch();

    await service.ingest(batch);

    expect(deps.repository.bulkInsert).not.toHaveBeenCalled();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('should not crash when repository throws', async () => {
    deps.repository.bulkInsert = vi.fn().mockRejectedValue(new Error('DB error'));
    service = new MetricsIngestionService(deps);
    const batch = makeValidBatch();

    await expect(service.ingest(batch)).resolves.not.toThrow();
    expect(deps.logger.error).toHaveBeenCalled();
  });

  it('should process multiple batches concurrently without crashing', async () => {
    const batches = Array.from({ length: 10 }, (_, i) => makeValidBatch(`agent-${i}`));

    await Promise.all(batches.map((b) => service.ingest(b)));

    expect(deps.repository.bulkInsert).toHaveBeenCalledTimes(10);
  });

  it('should rate limit batches from the same agent', async () => {
    const agentId = 'agent-flood';
    const tenantId = 'tenant-flood';
    // Create service with low rate limit for testing
    service = new MetricsIngestionService(deps, { rateLimitPerAgent: 3, rateLimitWindowMs: 1000 });
    const batches = Array.from({ length: 6 }, () => makeValidBatch(agentId, tenantId));

    await Promise.all(batches.map((b) => service.ingest(b)));

    // Should have limited calls to bulkInsert to max 3 within the window
    expect(deps.repository.bulkInsert).toHaveBeenCalledTimes(3);
    expect(deps.logger.warn).toHaveBeenCalled(); // rate limit warning logged
  });
});
