import type { ChangeCondition } from '@it-agents/shared';

export interface MetricDataPoint {
  value: number;
  timestamp: string;
}

export interface ChangeEvaluationResult {
  triggered: boolean;
  previousValue?: number;
  currentValue?: number;
}

export function evaluateChange(
  condition: ChangeCondition,
  previous: MetricDataPoint | null,
  current: MetricDataPoint,
): ChangeEvaluationResult {
  if (!previous) {
    return { triggered: false };
  }

  if (previous.value === current.value) {
    return { triggered: false };
  }

  // Check from/to filter
  if (condition.from !== undefined && condition.to !== undefined) {
    if (previous.value !== condition.from || current.value !== condition.to) {
      return { triggered: false };
    }
  }

  // Check change_percent
  if (condition.change_percent !== undefined) {
    const pctChange = previous.value !== 0
      ? Math.abs((current.value - previous.value) / previous.value) * 100
      : (current.value !== 0 ? Infinity : 0);

    if (pctChange < condition.change_percent) {
      return { triggered: false };
    }
  }

  return {
    triggered: true,
    previousValue: previous.value,
    currentValue: current.value,
  };
}
