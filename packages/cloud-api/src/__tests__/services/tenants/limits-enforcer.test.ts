import { describe, it, expect, vi } from 'vitest';
import { LimitsEnforcer } from '../../../services/tenants/limits-enforcer.js';
import type { LimitsEnforcerDeps } from '../../../services/tenants/limits-enforcer.js';

function createDeps(overrides: Partial<LimitsEnforcerDeps> = {}): LimitsEnforcerDeps {
  return {
    getTenantLimits: vi.fn().mockResolvedValue({ max_agents: 10, ai_quota_monthly: 50 }),
    countAgents: vi.fn().mockResolvedValue(5),
    countAiUsageThisMonth: vi.fn().mockResolvedValue(20),
    ...overrides,
  };
}

describe('limits-enforcer', () => {
  it('should allow agent registration when under limit', async () => {
    const deps = createDeps();
    const enforcer = new LimitsEnforcer(deps);

    await expect(enforcer.checkAgentLimit('tenant-1')).resolves.not.toThrow();
  });

  it('should reject agent registration when at limit', async () => {
    const deps = createDeps({ countAgents: vi.fn().mockResolvedValue(10) });
    const enforcer = new LimitsEnforcer(deps);

    await expect(enforcer.checkAgentLimit('tenant-1')).rejects.toThrow('Agent limit reached');
  });

  it('should allow AI usage when under quota', async () => {
    const deps = createDeps();
    const enforcer = new LimitsEnforcer(deps);

    await expect(enforcer.checkAiQuota('tenant-1')).resolves.not.toThrow();
  });

  it('should reject AI usage when quota exceeded', async () => {
    const deps = createDeps({ countAiUsageThisMonth: vi.fn().mockResolvedValue(50) });
    const enforcer = new LimitsEnforcer(deps);

    await expect(enforcer.checkAiQuota('tenant-1')).rejects.toThrow('AI quota exceeded');
  });

  it('should cache limits and not query DB on second call within TTL', async () => {
    const deps = createDeps();
    const enforcer = new LimitsEnforcer(deps);

    await enforcer.checkAgentLimit('tenant-1');
    await enforcer.checkAgentLimit('tenant-1');

    // getTenantLimits called only once due to cache
    expect(deps.getTenantLimits).toHaveBeenCalledTimes(1);
  });

  it('should invalidate cache when requested', async () => {
    const deps = createDeps();
    const enforcer = new LimitsEnforcer(deps);

    await enforcer.checkAgentLimit('tenant-1');
    enforcer.invalidateCache('tenant-1');
    await enforcer.checkAgentLimit('tenant-1');

    expect(deps.getTenantLimits).toHaveBeenCalledTimes(2);
  });
});
