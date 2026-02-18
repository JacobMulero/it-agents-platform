import type { MetricsBatch } from '@it-agents/shared';

export const MAX_BATCH_SIZE = 1000;
export const MAX_CLOCK_SKEW_SECONDS = 60;

export interface BatchValidationResult {
  valid: boolean;
  reason?: string;
}

export interface ValidatorDeps {
  agentExists: (agentId: string, tenantId: string) => Promise<boolean>;
}

export async function validateMetricsBatch(
  batch: MetricsBatch,
  deps: ValidatorDeps,
  now: Date = new Date(),
): Promise<BatchValidationResult> {
  // Check empty batch
  if (!batch.samples || batch.samples.length === 0) {
    return { valid: false, reason: 'Empty batch: no samples provided' };
  }

  // Check batch size
  if (batch.samples.length > MAX_BATCH_SIZE) {
    return {
      valid: false,
      reason: `Batch size ${batch.samples.length} exceeds max ${MAX_BATCH_SIZE}`,
    };
  }

  // Check future timestamps (clock skew tolerance = 60s)
  const maxAllowedMs = now.getTime() + MAX_CLOCK_SKEW_SECONDS * 1000;
  for (const sample of batch.samples) {
    const ts = new Date(sample.timestamp).getTime();
    if (ts > maxAllowedMs) {
      return {
        valid: false,
        reason: `Sample timestamp ${sample.timestamp} is too far in the future (max skew: ${MAX_CLOCK_SKEW_SECONDS}s)`,
      };
    }
  }

  // Check agent exists in tenant
  const exists = await deps.agentExists(batch.agent_id, batch.tenant_id);
  if (!exists) {
    return {
      valid: false,
      reason: `Agent ${batch.agent_id} not found in tenant ${batch.tenant_id}`,
    };
  }

  return { valid: true };
}
