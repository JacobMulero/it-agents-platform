import type { MetricsBatch, MetricSample } from '@it-agents/shared';
import type { BatchValidationResult } from './metrics-validator.js';
import type { MetricRow } from '../../repositories/metrics-repository.js';

export interface IMetricsValidator {
  validate: (batch: MetricsBatch) => Promise<BatchValidationResult>;
}

export interface IMetricsRepository {
  bulkInsert: (tenantId: string, rows: MetricRow[]) => Promise<void>;
}

export interface IngestionServiceDeps {
  validator: IMetricsValidator;
  repository: IMetricsRepository;
  logger: {
    info: (msg: string | object, ...args: unknown[]) => void;
    warn: (msg: string | object, ...args: unknown[]) => void;
    error: (msg: string | object, ...args: unknown[]) => void;
  };
  rateLimiter?: {
    checkServiceBusLimit?: (tenantId: string) => Promise<{ allowed: boolean }>;
    checkAgentMetricLimit?: (tenantId: string, agentId: string) => Promise<{ allowed: boolean }>;
  };
  aiDecisionLogger?: {
    recordDecision: (input: {
      tenant_id: string;
      agent_id: string | null;
      decision_type: 'metric_collection';
      prompt_sent: string;
      response_received?: string | null;
      context?: Record<string, unknown>;
      decision_made?: string | null;
      action_result?: string | null;
      model_used?: string | null;
      confidence_level?: number | null;
      tokens_used?: number | null;
      duration_ms?: number | null;
    }) => Promise<void>;
  };
}

export interface IngestionServiceConfig {
  /** Max batches accepted per agent per window (default: 10) */
  rateLimitPerAgent?: number;
  /** Rate limit window in ms (default: 60000 = 1 minute) */
  rateLimitWindowMs?: number;
}

function sampleToRow(sample: MetricSample): MetricRow {
  return {
    tenant_id: sample.tenant_id,
    agent_id: sample.agent_id,
    metric_name: sample.name,
    metric_value: sample.value,
    metric_unit: sample.unit,
    source: sample.source,
    tags: sample.tags ?? {},
    anomalies: sample.anomalies ?? [],
    collected_at: sample.timestamp,
  };
}

export class MetricsIngestionService {
  private readonly maxPerWindow: number;
  private readonly windowMs: number;
  /** agent_id -> count of batches accepted in current window */
  private readonly rateCounts = new Map<string, { count: number; windowStart: number }>();

  constructor(
    private readonly deps: IngestionServiceDeps,
    config: IngestionServiceConfig = {},
  ) {
    this.maxPerWindow = config.rateLimitPerAgent ?? 10;
    this.windowMs = config.rateLimitWindowMs ?? 60_000;
  }

  async ingest(batch: MetricsBatch): Promise<void> {
    try {
      if (this.deps.rateLimiter?.checkServiceBusLimit) {
        const sbDecision = await this.deps.rateLimiter.checkServiceBusLimit(batch.tenant_id);
        if (!sbDecision.allowed) {
          this.deps.logger.warn(
            { tenant_id: batch.tenant_id, agent_id: batch.agent_id },
            'Rate limit exceeded for tenant service bus messages, dropping metrics batch',
          );
          return;
        }
      }

      if (this.deps.rateLimiter?.checkAgentMetricLimit) {
        const agentDecision = await this.deps.rateLimiter.checkAgentMetricLimit(batch.tenant_id, batch.agent_id);
        if (!agentDecision.allowed) {
          this.deps.logger.warn(
            { tenant_id: batch.tenant_id, agent_id: batch.agent_id },
            'Rate limit exceeded for agent metrics, dropping batch',
          );
          return;
        }
      }

      // Rate limit check (fallback when external limiter is not provided)
      if (!this.deps.rateLimiter && !this.checkRateLimit(batch.agent_id)) {
        this.deps.logger.warn(
          { agent_id: batch.agent_id },
          'Rate limit exceeded for agent, dropping batch',
        );
        return;
      }

      const validation = await this.deps.validator.validate(batch);
      if (!validation.valid) {
        this.deps.logger.error(
          { agent_id: batch.agent_id, tenant_id: batch.tenant_id, reason: validation.reason },
          'Metrics batch validation failed',
        );
        return;
      }

      const rows = batch.samples.map(sampleToRow);
      await this.deps.repository.bulkInsert(batch.tenant_id, rows);

      const aiSamples = batch.samples.filter((sample) => sample.source === 'ai');
      if (aiSamples.length > 0 && this.deps.aiDecisionLogger) {
        const metricNames = Array.from(new Set(aiSamples.map((sample) => sample.name)));
        await this.deps.aiDecisionLogger.recordDecision({
          tenant_id: batch.tenant_id,
          agent_id: batch.agent_id,
          decision_type: 'metric_collection',
          prompt_sent: `AI metric collection: ${metricNames.join(', ')}`,
          response_received: JSON.stringify(aiSamples),
          context: {
            agent_id: batch.agent_id,
            sample_count: aiSamples.length,
            collected_at: batch.collected_at,
          },
          decision_made: 'metrics_ingested',
        });
      }

      this.deps.logger.info(
        { agent_id: batch.agent_id, count: rows.length },
        'Metrics batch ingested',
      );
    } catch (err) {
      this.deps.logger.error(
        { agent_id: batch.agent_id, err },
        'Unexpected error ingesting metrics batch',
      );
    }
  }

  private checkRateLimit(agentId: string): boolean {
    const now = Date.now();
    const entry = this.rateCounts.get(agentId);

    if (!entry || now - entry.windowStart >= this.windowMs) {
      // New window
      this.rateCounts.set(agentId, { count: 1, windowStart: now });
      return true;
    }

    if (entry.count >= this.maxPerWindow) {
      return false;
    }

    entry.count++;
    return true;
  }
}
