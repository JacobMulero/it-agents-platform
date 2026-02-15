import { describe, it, expect } from 'vitest';
import {
  calculateBackoff,
  INITIAL_DELAY_MS,
  MAX_DELAY_MS,
} from '../../../services/service-bus/reconnect.js';

describe('reconnect - exponential backoff', () => {
  it('should return INITIAL_DELAY_MS for attempt 0', () => {
    expect(calculateBackoff(0)).toBe(INITIAL_DELAY_MS);
  });

  it('should double delay for each attempt', () => {
    expect(calculateBackoff(0)).toBe(1000);
    expect(calculateBackoff(1)).toBe(2000);
    expect(calculateBackoff(2)).toBe(4000);
    expect(calculateBackoff(3)).toBe(8000);
    expect(calculateBackoff(4)).toBe(16000);
    expect(calculateBackoff(5)).toBe(32000);
  });

  it('should cap at MAX_DELAY_MS (60s)', () => {
    expect(calculateBackoff(6)).toBe(MAX_DELAY_MS); // 64000 -> capped to 60000
    expect(calculateBackoff(10)).toBe(MAX_DELAY_MS);
    expect(calculateBackoff(100)).toBe(MAX_DELAY_MS);
  });
});
