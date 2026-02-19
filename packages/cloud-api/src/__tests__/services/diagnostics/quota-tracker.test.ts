import { describe, it, expect, vi } from 'vitest';
import { QuotaTracker } from '../../../services/diagnostics/quota-tracker.js';
import type { QuotaTrackerDeps } from '../../../services/diagnostics/quota-tracker.js';

function createDeps(overrides: Partial<QuotaTrackerDeps> = {}): QuotaTrackerDeps {
  return {
    checkAndIncrementQuota: vi.fn().mockResolvedValue({ allowed: true, count: 5, limit: 100 }),
    getQuotaUsage: vi.fn().mockResolvedValue({ count: 5, limit: 100, month: '2026-02' }),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('quota-tracker', () => {
  it('should allow when quota is available', async () => {
    const deps = createDeps();
    const tracker = new QuotaTracker(deps);
    const result = await tracker.checkAndIncrement('tenant-1');

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(95);
  });

  it('should deny when quota is exhausted', async () => {
    const deps = createDeps({
      checkAndIncrementQuota: vi.fn().mockResolvedValue({ allowed: false, count: 100, limit: 100 }),
    });
    const tracker = new QuotaTracker(deps);
    const result = await tracker.checkAndIncrement('tenant-1');

    expect(result.allowed).toBe(false);
    expect(result.remaining).toBe(0);
  });

  it('should return usage for current month', async () => {
    const deps = createDeps();
    const tracker = new QuotaTracker(deps);
    const usage = await tracker.getUsage('tenant-1');

    expect(usage.count).toBe(5);
    expect(usage.limit).toBe(100);
    expect(usage.month).toBe('2026-02');
  });

  it('should handle first-time tenant with no quota record', async () => {
    const deps = createDeps({
      checkAndIncrementQuota: vi.fn().mockResolvedValue({ allowed: true, count: 1, limit: 50 }),
    });
    const tracker = new QuotaTracker(deps);
    const result = await tracker.checkAndIncrement('new-tenant');

    expect(result.allowed).toBe(true);
    expect(result.remaining).toBe(49);
  });
});
