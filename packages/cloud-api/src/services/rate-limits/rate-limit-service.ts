import type pg from 'pg';
import { DEFAULT_TENANT_LIMITS, type TenantLimits } from '@it-agents/shared';
import { withTenantContext } from '../../db/tenant-context.js';

const WINDOW_SECONDS = 60;
const USAGE_WINDOW_MS = 60 * 60 * 1000;
const CLEANUP_WINDOW_MS = 2 * 60 * 60 * 1000;
const ALERT_THRESHOLD_PCT = 0.8;

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  currentCount: number;
  limit: number;
}

export interface TenantUsageSummary {
  tenant_id: string;
  usage: {
    api_requests_last_hour: number;
    service_bus_messages_last_hour: number;
    storage_mb_used: number;
  };
  limits: Pick<
    TenantLimits,
    | 'max_api_requests_per_minute'
    | 'max_service_bus_messages_per_minute'
    | 'max_heartbeats_per_minute'
    | 'max_metric_batches_per_minute'
    | 'max_command_results_per_minute'
    | 'storage_mb'
  >;
}

export interface RateLimitMetrics {
  recordRateLimitHit: (tenantId: string, key: string) => void;
}

export interface RateLimitServiceDeps {
  pool: pg.Pool;
  logger: { info: Function; warn: Function; error: Function };
  now?: () => Date;
  metrics?: RateLimitMetrics;
  notifyThreshold?: (input: { tenantId: string; key: string; current: number; limit: number }) => Promise<void> | void;
}

const DEFAULT_LIMITS: TenantLimits = DEFAULT_TENANT_LIMITS;

export class RateLimitService {
  constructor(private readonly deps: RateLimitServiceDeps) {}

  async getTenantLimits(tenantId: string): Promise<TenantLimits> {
    return withTenantContext(this.deps.pool, tenantId, async (client) => {
      const { rows } = await client.query<TenantLimits>(
        `SELECT max_agents, retention_days, command_timeout_ms, ai_quota_monthly, storage_mb,
                max_api_requests_per_minute, max_service_bus_messages_per_minute,
                max_heartbeats_per_minute, max_metric_batches_per_minute, max_command_results_per_minute
         FROM tenant_limits WHERE tenant_id = $1`,
        [tenantId],
      );

      if (!rows[0]) {
        return DEFAULT_LIMITS;
      }

      return {
        ...DEFAULT_LIMITS,
        ...rows[0],
      };
    });
  }

  async checkApiLimit(tenantId: string): Promise<RateLimitDecision> {
    const limits = await this.getTenantLimits(tenantId);
    return this.checkAndIncrement(tenantId, 'api', limits.max_api_requests_per_minute);
  }

  async checkServiceBusLimit(tenantId: string): Promise<RateLimitDecision> {
    const limits = await this.getTenantLimits(tenantId);
    return this.checkAndIncrement(tenantId, 'service_bus', limits.max_service_bus_messages_per_minute);
  }

  async checkAgentHeartbeatLimit(tenantId: string, agentId: string): Promise<RateLimitDecision> {
    const limits = await this.getTenantLimits(tenantId);
    return this.checkAndIncrement(tenantId, `agent:heartbeat:${agentId}`, limits.max_heartbeats_per_minute);
  }

  async checkAgentMetricLimit(tenantId: string, agentId: string): Promise<RateLimitDecision> {
    const limits = await this.getTenantLimits(tenantId);
    return this.checkAndIncrement(tenantId, `agent:metrics:${agentId}`, limits.max_metric_batches_per_minute);
  }

  async checkAgentCommandResultLimit(tenantId: string, agentId: string): Promise<RateLimitDecision> {
    const limits = await this.getTenantLimits(tenantId);
    return this.checkAndIncrement(tenantId, `agent:command_results:${agentId}`, limits.max_command_results_per_minute);
  }

  async getTenantUsage(tenantId: string): Promise<TenantUsageSummary> {
    const now = this.now();
    const since = new Date(now.getTime() - USAGE_WINDOW_MS).toISOString();
    const limits = await this.getTenantLimits(tenantId);

    return withTenantContext(this.deps.pool, tenantId, async (client) => {
      const apiCountRes = await client.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM rate_limit_events
         WHERE tenant_id = $1 AND key = 'api' AND occurred_at >= $2`,
        [tenantId, since],
      );

      const sbCountRes = await client.query<{ count: number }>(
        `SELECT COUNT(*)::int AS count
         FROM rate_limit_events
         WHERE tenant_id = $1 AND key = 'service_bus' AND occurred_at >= $2`,
        [tenantId, since],
      );

      const storageRes = await client.query<{ storage_mb_used: number }>(
        'SELECT storage_mb_used FROM tenant_storage_usage WHERE tenant_id = $1',
        [tenantId],
      );

      return {
        tenant_id: tenantId,
        usage: {
          api_requests_last_hour: apiCountRes.rows[0]?.count ?? 0,
          service_bus_messages_last_hour: sbCountRes.rows[0]?.count ?? 0,
          storage_mb_used: storageRes.rows[0]?.storage_mb_used ?? 0,
        },
        limits: {
          max_api_requests_per_minute: limits.max_api_requests_per_minute,
          max_service_bus_messages_per_minute: limits.max_service_bus_messages_per_minute,
          max_heartbeats_per_minute: limits.max_heartbeats_per_minute,
          max_metric_batches_per_minute: limits.max_metric_batches_per_minute,
          max_command_results_per_minute: limits.max_command_results_per_minute,
          storage_mb: limits.storage_mb,
        },
      };
    });
  }

  private now(): Date {
    return this.deps.now ? this.deps.now() : new Date();
  }

  private async checkAndIncrement(
    tenantId: string,
    key: string,
    limit: number,
  ): Promise<RateLimitDecision> {
    const now = this.now();
    const windowStart = new Date(now.getTime() - WINDOW_SECONDS * 1000).toISOString();
    const cleanupBefore = new Date(now.getTime() - CLEANUP_WINDOW_MS).toISOString();

    return withTenantContext(this.deps.pool, tenantId, async (client) => {
      await client.query(
        'DELETE FROM rate_limit_events WHERE tenant_id = $1 AND key = $2 AND occurred_at < $3',
        [tenantId, key, cleanupBefore],
      );

      const { rows } = await client.query<{ count: number; oldest: string | null }>(
        `SELECT COUNT(*)::int AS count, MIN(occurred_at) AS oldest
         FROM rate_limit_events
         WHERE tenant_id = $1 AND key = $2 AND occurred_at >= $3`,
        [tenantId, key, windowStart],
      );

      const count = rows[0]?.count ?? 0;
      const oldest = rows[0]?.oldest ?? null;

      if (count >= limit) {
        const retryAfterSeconds = this.calculateRetryAfter(now, oldest, WINDOW_SECONDS);
        this.recordRateLimitHit(tenantId, key);
        return {
          allowed: false,
          retryAfterSeconds,
          currentCount: count,
          limit,
        };
      }

      await client.query(
        `INSERT INTO rate_limit_events (tenant_id, key, occurred_at)
         VALUES ($1, $2, $3)`,
        [tenantId, key, now.toISOString()],
      );

      const nextCount = count + 1;
      await this.maybeNotifyThreshold(client, tenantId, key, nextCount, limit, now);

      return {
        allowed: true,
        retryAfterSeconds: 0,
        currentCount: nextCount,
        limit,
      };
    });
  }

  private calculateRetryAfter(now: Date, oldest: string | null, windowSeconds: number): number {
    if (!oldest) return windowSeconds;
    const oldestMs = new Date(oldest).getTime();
    const diff = oldestMs + windowSeconds * 1000 - now.getTime();
    return Math.max(1, Math.ceil(diff / 1000));
  }

  private recordRateLimitHit(tenantId: string, key: string): void {
    if (this.deps.metrics) {
      this.deps.metrics.recordRateLimitHit(tenantId, key);
    }
  }

  private async maybeNotifyThreshold(
    client: pg.PoolClient,
    tenantId: string,
    key: string,
    current: number,
    limit: number,
    now: Date,
  ): Promise<void> {
    if (limit <= 0) return;
    const threshold = Math.ceil(limit * ALERT_THRESHOLD_PCT);
    if (current < threshold) return;

    const since = new Date(now.getTime() - USAGE_WINDOW_MS).toISOString();
    const { rows } = await client.query<{ id: string }>(
      `SELECT id FROM rate_limit_alerts
       WHERE tenant_id = $1 AND key = $2 AND triggered_at >= $3
       LIMIT 1`,
      [tenantId, key, since],
    );

    if (rows.length > 0) return;

    await client.query(
      `INSERT INTO rate_limit_alerts (tenant_id, key, threshold_pct, triggered_at)
       VALUES ($1, $2, $3, $4)`,
      [tenantId, key, Math.round(ALERT_THRESHOLD_PCT * 100), now.toISOString()],
    );

    if (this.deps.notifyThreshold) {
      try {
        await this.deps.notifyThreshold({ tenantId, key, current, limit });
      } catch (error) {
        this.deps.logger.warn({ tenantId, key, error }, 'Rate limit threshold notification failed');
      }
    } else {
      this.deps.logger.warn(
        { tenantId, key, current, limit },
        'Tenant reached rate limit threshold',
      );
    }
  }
}
