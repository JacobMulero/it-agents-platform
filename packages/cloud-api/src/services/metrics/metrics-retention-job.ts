export interface RetentionJobDeps {
  /** Returns list of partition names dropped */
  dropOldPartitions: () => Promise<string[]>;
  /** Returns list of partition names created */
  createFuturePartitions: () => Promise<string[]>;
  logger: {
    info: (msg: string | object, ...args: unknown[]) => void;
    warn: (msg: string | object, ...args: unknown[]) => void;
    error: (msg: string | object, ...args: unknown[]) => void;
  };
}

export interface RetentionJobConfig {
  /** Interval between runs in ms (default: 3600000 = 1 hour) */
  intervalMs?: number;
  /** Retention period in days (default: 7) */
  retentionDays?: number;
  /** Weeks ahead to create partitions (default: 4) */
  weeksAhead?: number;
}

export class MetricsRetentionJob {
  private readonly intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly deps: RetentionJobDeps,
    config: RetentionJobConfig = {},
  ) {
    this.intervalMs = config.intervalMs ?? 3_600_000; // 1 hour
  }

  async run(): Promise<void> {
    let dropped: string[] = [];
    let created: string[] = [];

    // Drop old partitions - catch error so createFuturePartitions still runs
    try {
      dropped = await this.deps.dropOldPartitions();
    } catch (err) {
      this.deps.logger.error({ err }, 'Failed to drop old metric partitions');
    }

    // Create future partitions - independently idempotent
    try {
      created = await this.deps.createFuturePartitions();
    } catch (err) {
      this.deps.logger.error({ err }, 'Failed to create future metric partitions');
    }

    this.deps.logger.info(
      { dropped: dropped.length, created: created.length, droppedNames: dropped, createdNames: created },
      'Metrics retention job completed',
    );
  }

  start(): void {
    if (this.timer) return;
    // First run via setTimeout(0) so fake timers can control it in tests
    setTimeout(() => void this.run(), 0);
    this.timer = setInterval(() => {
      void this.run();
    }, this.intervalMs);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
