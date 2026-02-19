export interface GracefulShutdownDeps {
  stopAcceptingCommands: () => void;
  hasRunningCommand: () => boolean;
  waitForCommandCompletion: (timeoutMs: number) => Promise<boolean>;
  killRunningCommand: () => Promise<void>;
  stopHeartbeat: () => Promise<void>;
  closeServiceBus: () => Promise<void>;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class GracefulShutdown {
  constructor(private readonly deps: GracefulShutdownDeps) {}

  async execute(): Promise<void> {
    this.deps.logger.info('Starting graceful shutdown');

    // 1. Stop accepting new commands
    this.deps.stopAcceptingCommands();

    // 2. Wait for running commands
    if (this.deps.hasRunningCommand()) {
      this.deps.logger.info('Waiting for running command to complete (max 60s)');
      const completed = await this.deps.waitForCommandCompletion(60000);
      if (!completed) {
        this.deps.logger.warn('Command did not complete in time, killing');
        await this.deps.killRunningCommand();
      }
    }

    // 3. Stop heartbeat
    await this.deps.stopHeartbeat();

    // 4. Close Service Bus
    await this.deps.closeServiceBus();

    this.deps.logger.info('Graceful shutdown complete');
  }
}
