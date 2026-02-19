import type { UpdateStatus } from '@it-agents/shared';

interface RunnerResult {
  success: boolean;
  rolledBack?: boolean;
  reason?: string;
}

export interface UpdateApplyServiceDeps {
  gracefulShutdown: () => Promise<void>;
  saveState: (state: Record<string, unknown>) => Promise<void>;
  clearState: () => Promise<void>;
  runUpdateRunner: (packagePath: string, backupPath: string) => Promise<RunnerResult>;
  reportStatus: (updateId: string, status: UpdateStatus, errorMessage?: string) => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

interface ApplyInput {
  updateId: string;
  version: string;
  previousVersion: string;
  packagePath: string;
}

export class UpdateApplyService {
  private applying = false;

  constructor(private readonly deps: UpdateApplyServiceDeps) {}

  async apply(input: ApplyInput): Promise<void> {
    if (this.applying) {
      throw new Error('busy_updating');
    }

    this.applying = true;

    try {
      this.deps.logger.info('Starting update apply', { updateId: input.updateId, version: input.version });

      // 1. Graceful shutdown
      await this.deps.gracefulShutdown();

      // 2. Save state for recovery
      await this.deps.saveState({
        status: 'applying',
        previous_version: input.previousVersion,
        target_version: input.version,
        started_at: new Date().toISOString(),
        backup_path: `~/.it-agents/backup/${input.previousVersion}/`,
      });

      // 3. Run update runner (swap binaries, health check, etc.)
      const result = await this.deps.runUpdateRunner(input.packagePath, `~/.it-agents/backup/${input.previousVersion}/`);

      // 4. Report result
      if (result.success) {
        await this.deps.reportStatus(input.updateId, 'success');
        await this.deps.clearState();
      } else if (result.rolledBack) {
        await this.deps.reportStatus(input.updateId, 'rollback', result.reason);
        await this.deps.clearState();
      } else {
        await this.deps.reportStatus(input.updateId, 'failed', result.reason);
      }
    } finally {
      this.applying = false;
    }
  }
}
