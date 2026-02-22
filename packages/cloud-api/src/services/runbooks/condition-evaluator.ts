import type { RunbookStepCondition, StepResult } from '@it-agents/shared';

const EXIT_CODE_RE = /^exit_code\s*==\s*0$/i;
const OUTPUT_CONTAINS_RE = /^output_contains\(["'](.+)["']\)$/i;
const OUTPUT_NOT_CONTAINS_RE = /^output_not_contains\(["'](.+)["']\)$/i;

export function evaluateSuccessCondition(
  condition: string | undefined,
  output: string | null | undefined,
  exitCode: number | null | undefined,
): boolean {
  const trimmed = condition?.trim();
  const safeOutput = output ?? '';

  if (!trimmed) {
    return exitCode === 0;
  }

  if (EXIT_CODE_RE.test(trimmed)) {
    return exitCode === 0;
  }

  const containsMatch = trimmed.match(OUTPUT_CONTAINS_RE);
  if (containsMatch) {
    return safeOutput.includes(containsMatch[1]);
  }

  const notContainsMatch = trimmed.match(OUTPUT_NOT_CONTAINS_RE);
  if (notContainsMatch) {
    return !safeOutput.includes(notContainsMatch[1]);
  }

  return false;
}

export function evaluateStepCondition(
  condition: RunbookStepCondition | undefined,
  previousResult?: StepResult | null,
): boolean {
  if (!condition || condition.type === 'always') return true;

  if (condition.type === 'previous_step_succeeded') {
    return previousResult?.status === 'success';
  }

  const output = previousResult?.output ?? '';

  if (condition.type === 'output_contains') {
    if (!condition.value) return false;
    return output.includes(condition.value);
  }

  if (condition.type === 'output_not_contains') {
    if (!condition.value) return false;
    return !output.includes(condition.value);
  }

  return false;
}
