import { describe, it, expect } from 'vitest';
import { evaluateChange, type MetricDataPoint } from '../../../../services/alerts/evaluators/change-evaluator.js';
import type { ChangeCondition } from '@it-agents/shared';

describe('change-evaluator', () => {
  it('should trigger when value changed (no from/to filter)', () => {
    const condition: ChangeCondition = { type: 'change' };
    const previous: MetricDataPoint = { value: 1, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 0, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(true);
    expect(result.previousValue).toBe(1);
    expect(result.currentValue).toBe(0);
  });

  it('should NOT trigger when value has not changed', () => {
    const condition: ChangeCondition = { type: 'change' };
    const previous: MetricDataPoint = { value: 1, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 1, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(false);
  });

  it('should trigger only when matching from/to filter', () => {
    const condition: ChangeCondition = { type: 'change', from: 1, to: 0 };
    const previous: MetricDataPoint = { value: 1, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 0, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(true);
  });

  it('should NOT trigger when from/to filter does not match direction', () => {
    const condition: ChangeCondition = { type: 'change', from: 1, to: 0 };
    const previous: MetricDataPoint = { value: 0, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 1, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(false);
  });

  it('should trigger on change_percent exceeded', () => {
    const condition: ChangeCondition = { type: 'change', change_percent: 20 };
    const previous: MetricDataPoint = { value: 100, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 130, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(true);
  });

  it('should NOT trigger when change is below change_percent', () => {
    const condition: ChangeCondition = { type: 'change', change_percent: 20 };
    const previous: MetricDataPoint = { value: 100, timestamp: new Date(Date.now() - 60000).toISOString() };
    const current: MetricDataPoint = { value: 110, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, previous, current);

    expect(result.triggered).toBe(false);
  });

  it('should return triggered=false when no previous value', () => {
    const condition: ChangeCondition = { type: 'change' };
    const current: MetricDataPoint = { value: 0, timestamp: new Date().toISOString() };

    const result = evaluateChange(condition, null, current);

    expect(result.triggered).toBe(false);
  });
});
