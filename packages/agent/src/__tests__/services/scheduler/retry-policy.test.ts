import { describe, it, expect } from 'vitest';
import { calculateRetryDelay, shouldRetry } from '../../../services/scheduler/retry-policy.js';

describe('RetryPolicy', () => {
  describe('calculateRetryDelay', () => {
    it('should return base delay for attempt 0', () => {
      const delay = calculateRetryDelay(0, { max_retries: 3, backoff_base: 60, backoff_cap: 3600 });
      // 60 * 2^0 = 60, with +/- 10% jitter: 54-66
      expect(delay).toBeGreaterThanOrEqual(54);
      expect(delay).toBeLessThanOrEqual(66);
    });

    it('should double delay for each attempt', () => {
      const delay = calculateRetryDelay(2, { max_retries: 3, backoff_base: 60, backoff_cap: 3600 });
      // 60 * 2^2 = 240, with +/- 10% jitter: 216-264
      expect(delay).toBeGreaterThanOrEqual(216);
      expect(delay).toBeLessThanOrEqual(264);
    });

    it('should cap delay at backoff_cap', () => {
      const delay = calculateRetryDelay(10, { max_retries: 15, backoff_base: 60, backoff_cap: 3600 });
      // 60 * 2^10 = 61440, capped to 3600, with jitter: 3240-3960
      expect(delay).toBeLessThanOrEqual(3960);
      expect(delay).toBeGreaterThanOrEqual(3240);
    });
  });

  describe('shouldRetry', () => {
    it('should return true when attempt < max_retries', () => {
      expect(shouldRetry(0, { max_retries: 3, backoff_base: 60, backoff_cap: 3600 })).toBe(true);
      expect(shouldRetry(2, { max_retries: 3, backoff_base: 60, backoff_cap: 3600 })).toBe(true);
    });

    it('should return false when attempt >= max_retries', () => {
      expect(shouldRetry(3, { max_retries: 3, backoff_base: 60, backoff_cap: 3600 })).toBe(false);
    });

    it('should return false when max_retries is 0', () => {
      expect(shouldRetry(0, { max_retries: 0, backoff_base: 60, backoff_cap: 3600 })).toBe(false);
    });
  });
});
