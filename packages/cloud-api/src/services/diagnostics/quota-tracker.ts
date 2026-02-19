export interface QuotaRecord {
  allowed: boolean;
  count: number;
  limit: number;
}

export interface QuotaUsage {
  count: number;
  limit: number;
  month: string;
}

export interface QuotaTrackerDeps {
  checkAndIncrementQuota: (tenantId: string) => Promise<QuotaRecord>;
  getQuotaUsage: (tenantId: string) => Promise<QuotaUsage>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface QuotaCheckResult {
  allowed: boolean;
  remaining: number;
}

export class QuotaTracker {
  constructor(private readonly deps: QuotaTrackerDeps) {}

  async checkAndIncrement(tenantId: string): Promise<QuotaCheckResult> {
    const record = await this.deps.checkAndIncrementQuota(tenantId);

    if (!record.allowed) {
      this.deps.logger.warn('Quota exhausted', { tenantId });
      return { allowed: false, remaining: 0 };
    }

    const remaining = record.limit - record.count;
    return { allowed: true, remaining };
  }

  async getUsage(tenantId: string): Promise<QuotaUsage> {
    return this.deps.getQuotaUsage(tenantId);
  }
}
