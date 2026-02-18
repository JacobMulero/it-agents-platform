import { describe, it, expect } from 'vitest';
import { evaluateAbsence } from '../../../../services/alerts/evaluators/absence-evaluator.js';

describe('absence-evaluator', () => {
  it('should trigger when last metric is older than duration', () => {
    const durationSeconds = 600; // 10 min
    const lastMetricAt = new Date(Date.now() - 15 * 60 * 1000).toISOString(); // 15 min ago

    const result = evaluateAbsence(durationSeconds, lastMetricAt);

    expect(result.triggered).toBe(true);
  });

  it('should NOT trigger when last metric is recent', () => {
    const durationSeconds = 600; // 10 min
    const lastMetricAt = new Date(Date.now() - 5 * 60 * 1000).toISOString(); // 5 min ago

    const result = evaluateAbsence(durationSeconds, lastMetricAt);

    expect(result.triggered).toBe(false);
  });

  it('should trigger when no metrics exist (null lastMetricAt)', () => {
    const durationSeconds = 600;

    const result = evaluateAbsence(durationSeconds, null);

    expect(result.triggered).toBe(true);
  });
});
