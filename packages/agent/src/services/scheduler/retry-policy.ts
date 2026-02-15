import type { RetryPolicy } from '@it-agents/shared';

export function calculateRetryDelay(attempt: number, policy: RetryPolicy): number {
  const baseDelay = Math.min(
    policy.backoff_base * Math.pow(2, attempt),
    policy.backoff_cap,
  );
  // Jitter: +/- 10%
  const jitter = 1 + (Math.random() * 0.2 - 0.1);
  return Math.round(baseDelay * jitter);
}

export function shouldRetry(attempt: number, policy: RetryPolicy): boolean {
  return attempt < policy.max_retries;
}
