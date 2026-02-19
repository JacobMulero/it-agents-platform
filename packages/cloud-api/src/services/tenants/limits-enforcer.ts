interface CachedLimits {
  max_agents: number;
  ai_quota_monthly: number;
  cachedAt: number;
}

export interface LimitsEnforcerDeps {
  getTenantLimits: (tenantId: string) => Promise<{ max_agents: number; ai_quota_monthly: number }>;
  countAgents: (tenantId: string) => Promise<number>;
  countAiUsageThisMonth: (tenantId: string) => Promise<number>;
}

const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

export class LimitsEnforcer {
  private cache = new Map<string, CachedLimits>();

  constructor(private readonly deps: LimitsEnforcerDeps) {}

  async checkAgentLimit(tenantId: string): Promise<void> {
    const limits = await this.getLimits(tenantId);
    const count = await this.deps.countAgents(tenantId);

    if (count >= limits.max_agents) {
      throw new Error('Agent limit reached');
    }
  }

  async checkAiQuota(tenantId: string): Promise<void> {
    const limits = await this.getLimits(tenantId);
    const usage = await this.deps.countAiUsageThisMonth(tenantId);

    if (usage >= limits.ai_quota_monthly) {
      throw new Error('AI quota exceeded');
    }
  }

  invalidateCache(tenantId: string): void {
    this.cache.delete(tenantId);
  }

  private async getLimits(tenantId: string): Promise<CachedLimits> {
    const cached = this.cache.get(tenantId);
    if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
      return cached;
    }

    const limits = await this.deps.getTenantLimits(tenantId);
    const entry: CachedLimits = { ...limits, cachedAt: Date.now() };
    this.cache.set(tenantId, entry);
    return entry;
  }
}
