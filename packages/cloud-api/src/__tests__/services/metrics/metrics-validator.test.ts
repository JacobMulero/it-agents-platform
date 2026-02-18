import { describe, it, expect, vi } from 'vitest';
import type { MetricsBatch } from '@it-agents/shared';
import {
  validateMetricsBatch,
  type BatchValidationResult,
  type ValidatorDeps,
} from '../../../services/metrics/metrics-validator.js';

const MAX_BATCH_SIZE = 1000;
const MAX_CLOCK_SKEW_SECONDS = 60;

function makeValidBatch(overrides: Partial<MetricsBatch> = {}): MetricsBatch {
  const now = new Date();
  return {
    agent_id: 'aaaaaaaa-0000-0000-0000-111111111111',
    tenant_id: 'bbbbbbbb-0000-0000-0000-222222222222',
    collected_at: now.toISOString(),
    samples: [
      {
        name: 'cpu.usage_percent',
        value: 45.5,
        unit: 'percent',
        timestamp: now.toISOString(),
        agent_id: 'aaaaaaaa-0000-0000-0000-111111111111',
        tenant_id: 'bbbbbbbb-0000-0000-0000-222222222222',
        source: 'native',
      },
    ],
    ...overrides,
  };
}

function makeDeps(agentExists = true): ValidatorDeps {
  return {
    agentExists: vi.fn().mockResolvedValue(agentExists),
  };
}

describe('metrics-validator', () => {
  describe('validateMetricsBatch', () => {
    it('should accept a valid batch', async () => {
      const batch = makeValidBatch();
      const deps = makeDeps(true);

      const result: BatchValidationResult = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(true);
    });

    it('should reject batch with timestamp more than 60s in the future', async () => {
      const now = new Date();
      const futureTs = new Date(now.getTime() + (MAX_CLOCK_SKEW_SECONDS + 60) * 1000).toISOString();
      const batch = makeValidBatch({
        samples: [
          {
            name: 'cpu.usage_percent',
            value: 50,
            unit: 'percent',
            timestamp: futureTs,
            agent_id: 'aaaaaaaa-0000-0000-0000-111111111111',
            tenant_id: 'bbbbbbbb-0000-0000-0000-222222222222',
            source: 'native',
          },
        ],
      });
      const deps = makeDeps(true);

      const result = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/future/i);
    });

    it('should reject batch with more than 1000 samples', async () => {
      const now = new Date();
      const samples = Array.from({ length: MAX_BATCH_SIZE + 1 }, (_, i) => ({
        name: `metric.${i}`,
        value: i,
        unit: 'count',
        timestamp: now.toISOString(),
        agent_id: 'aaaaaaaa-0000-0000-0000-111111111111',
        tenant_id: 'bbbbbbbb-0000-0000-0000-222222222222',
        source: 'native' as const,
      }));
      const batch = makeValidBatch({ samples });
      const deps = makeDeps(true);

      const result = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/batch size/i);
    });

    it('should reject batch with non-existent agent', async () => {
      const batch = makeValidBatch();
      const deps = makeDeps(false); // agent not found

      const result = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/agent/i);
      expect(deps.agentExists).toHaveBeenCalledWith(batch.agent_id, batch.tenant_id);
    });

    it('should accept batch with sample timestamp within 60s in the future (clock skew tolerance)', async () => {
      const now = new Date();
      const slightlyFutureTs = new Date(now.getTime() + 30 * 1000).toISOString(); // +30s
      const batch = makeValidBatch({
        samples: [
          {
            name: 'cpu.usage_percent',
            value: 50,
            unit: 'percent',
            timestamp: slightlyFutureTs,
            agent_id: 'aaaaaaaa-0000-0000-0000-111111111111',
            tenant_id: 'bbbbbbbb-0000-0000-0000-222222222222',
            source: 'native',
          },
        ],
      });
      const deps = makeDeps(true);

      const result = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(true);
    });

    it('should reject empty batch (no samples)', async () => {
      const batch = makeValidBatch({ samples: [] });
      const deps = makeDeps(true);

      const result = await validateMetricsBatch(batch, deps);

      expect(result.valid).toBe(false);
      expect(result.reason).toMatch(/empty/i);
    });
  });
});
