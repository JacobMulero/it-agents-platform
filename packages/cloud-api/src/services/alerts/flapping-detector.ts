export interface FlappingConfig {
  /** Max transitions before considered flapping (default 3) */
  maxTransitions: number;
  /** Time window in ms (default 30 minutes) */
  windowMs: number;
}

export class FlappingDetector {
  private readonly transitions = new Map<string, number[]>();
  private readonly config: FlappingConfig;

  constructor(config: Partial<FlappingConfig> = {}) {
    this.config = {
      maxTransitions: config.maxTransitions ?? 3,
      windowMs: config.windowMs ?? 30 * 60 * 1000,
    };
  }

  recordTransition(alertKey: string): void {
    const now = Date.now();
    const timestamps = this.transitions.get(alertKey) ?? [];
    timestamps.push(now);
    this.transitions.set(alertKey, timestamps);
  }

  isFlapping(alertKey: string): boolean {
    const timestamps = this.transitions.get(alertKey);
    if (!timestamps) return false;

    const now = Date.now();
    const cutoff = now - this.config.windowMs;
    const recent = timestamps.filter((ts) => ts > cutoff);

    // Update stored timestamps to only keep recent
    this.transitions.set(alertKey, recent);

    return recent.length > this.config.maxTransitions;
  }
}
