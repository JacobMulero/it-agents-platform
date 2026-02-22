import { describe, it, expect } from 'vitest';
import {
  evaluateSuccessCondition,
  evaluateStepCondition,
} from '../../../services/runbooks/condition-evaluator.js';

const BASE_RESULT = {
  step_order: 1,
  status: 'success' as const,
  output: 'Service running',
};

describe('HIST-053 condition evaluator', () => {
  it('should evaluate success_condition expressions', () => {
    expect(evaluateSuccessCondition('exit_code == 0', 'ok', 0)).toBe(true);
    expect(evaluateSuccessCondition('exit_code == 0', 'fail', 1)).toBe(false);
    expect(evaluateSuccessCondition('output_contains("running")', 'Service running', 0)).toBe(true);
    expect(evaluateSuccessCondition('output_not_contains("error")', 'All good', 0)).toBe(true);
    expect(evaluateSuccessCondition('output_not_contains("error")', 'error found', 0)).toBe(false);
  });

  it('should evaluate step conditions based on previous output', () => {
    expect(evaluateStepCondition({ type: 'always' }, BASE_RESULT)).toBe(true);
    expect(evaluateStepCondition({ type: 'previous_step_succeeded' }, BASE_RESULT)).toBe(true);
    expect(
      evaluateStepCondition({ type: 'output_contains', value: 'running' }, BASE_RESULT),
    ).toBe(true);
    expect(
      evaluateStepCondition({ type: 'output_not_contains', value: 'error' }, BASE_RESULT),
    ).toBe(true);
  });
});
