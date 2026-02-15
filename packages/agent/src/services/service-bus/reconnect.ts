export const INITIAL_DELAY_MS = 1000;
export const MAX_DELAY_MS = 60000;

export function calculateBackoff(attempt: number): number {
  const delay = INITIAL_DELAY_MS * Math.pow(2, attempt);
  return Math.min(delay, MAX_DELAY_MS);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
