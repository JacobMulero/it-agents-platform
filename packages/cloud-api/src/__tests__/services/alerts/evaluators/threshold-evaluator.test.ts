import { describe, it, expect } from 'vitest';
import { evaluateThreshold, type MetricDataPoint } from '../../../../services/alerts/evaluators/threshold-evaluator.js';
import type { ThresholdCondition } from '@it-agents/shared';

function makePoints(values: number[]): MetricDataPoint[] {
  const now = Date.now();
  return values.map((v, i) => ({
    value: v,
    timestamp: new Date(now - (values.length - i) * 1000).toISOString(),
  }));
}

describe('threshold-evaluator', () => {
  it('should trigger when ALL values exceed threshold during window', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '>', value: 90 };
    const points = makePoints([91, 93, 95, 92, 94]);

    const result = evaluateThreshold(condition, points);

    expect(result.triggered).toBe(true);
    expect(result.value).toBeDefined();
  });

  it('should NOT trigger when one value is below threshold', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '>', value: 90 };
    const points = makePoints([91, 93, 85, 92, 94]);

    const result = evaluateThreshold(condition, points);

    expect(result.triggered).toBe(false);
  });

  it('should handle <= operator correctly', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '<=', value: 10 };
    const points = makePoints([5, 8, 3, 10, 7]);

    const result = evaluateThreshold(condition, points);

    expect(result.triggered).toBe(true);
  });

  it('should handle == operator correctly', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '==', value: 0 };
    const points = makePoints([0, 0, 0]);

    const result = evaluateThreshold(condition, points);

    expect(result.triggered).toBe(true);
  });

  it('should return triggered=false for empty points', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '>', value: 90 };

    const result = evaluateThreshold(condition, []);

    expect(result.triggered).toBe(false);
  });

  it('should return the most recent value when triggered', () => {
    const condition: ThresholdCondition = { type: 'threshold', operator: '>', value: 90 };
    const points = makePoints([91, 93, 95]);

    const result = evaluateThreshold(condition, points);

    expect(result.triggered).toBe(true);
    expect(result.value).toBe(95);
  });
});
