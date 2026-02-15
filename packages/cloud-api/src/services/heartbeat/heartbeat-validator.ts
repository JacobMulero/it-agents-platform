const CLOCK_SKEW_TOLERANCE_MS = 5000;
const STALE_THRESHOLD_MS = 5 * 60 * 1000; // 5 minutes

export interface TimestampValidation {
  valid: true;
  adjustedTimestamp: string;
  warning?: 'CLOCK_SKEW' | 'STALE_HEARTBEAT';
}

export function validateTimestamp(
  timestamp: string,
  now: Date = new Date(),
): TimestampValidation {
  const ts = new Date(timestamp);
  const diff = ts.getTime() - now.getTime();

  if (diff > CLOCK_SKEW_TOLERANCE_MS) {
    return {
      valid: true,
      adjustedTimestamp: now.toISOString(),
      warning: 'CLOCK_SKEW',
    };
  }

  if (-diff > STALE_THRESHOLD_MS) {
    return {
      valid: true,
      adjustedTimestamp: timestamp,
      warning: 'STALE_HEARTBEAT',
    };
  }

  return { valid: true, adjustedTimestamp: timestamp };
}
