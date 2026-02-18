export interface AbsenceEvaluationResult {
  triggered: boolean;
}

export function evaluateAbsence(
  durationSeconds: number,
  lastMetricAt: string | null,
  now: Date = new Date(),
): AbsenceEvaluationResult {
  if (!lastMetricAt) {
    return { triggered: true };
  }

  const lastTs = new Date(lastMetricAt).getTime();
  const elapsed = now.getTime() - lastTs;

  return { triggered: elapsed > durationSeconds * 1000 };
}
