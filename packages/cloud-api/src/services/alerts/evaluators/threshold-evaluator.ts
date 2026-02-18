import type { ThresholdCondition, ThresholdOperator } from '@it-agents/shared';

export interface MetricDataPoint {
  value: number;
  timestamp: string;
}

export interface EvaluationResult {
  triggered: boolean;
  value?: number;
}

const COMPARATORS: Record<ThresholdOperator, (a: number, b: number) => boolean> = {
  '>': (a, b) => a > b,
  '>=': (a, b) => a >= b,
  '<': (a, b) => a < b,
  '<=': (a, b) => a <= b,
  '==': (a, b) => a === b,
};

export function evaluateThreshold(
  condition: ThresholdCondition,
  points: MetricDataPoint[],
): EvaluationResult {
  if (points.length === 0) {
    return { triggered: false };
  }

  const compare = COMPARATORS[condition.operator];
  const allMatch = points.every((p) => compare(p.value, condition.value));

  if (!allMatch) {
    return { triggered: false };
  }

  // Return the most recent value
  const lastPoint = points[points.length - 1];
  return { triggered: true, value: lastPoint.value };
}
