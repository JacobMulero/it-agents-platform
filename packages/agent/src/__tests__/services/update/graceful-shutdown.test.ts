import { describe, it, expect, vi } from 'vitest';
import { GracefulShutdown } from '../../../services/update/graceful-shutdown.js';
import type { GracefulShutdownDeps } from '../../../services/update/graceful-shutdown.js';

function createDeps(overrides: Partial<GracefulShutdownDeps> = {}): GracefulShutdownDeps {
  return {
    stopAcceptingCommands: vi.fn(),
    hasRunningCommand: vi.fn().mockReturnValue(false),
    waitForCommandCompletion: vi.fn().mockResolvedValue(true),
    killRunningCommand: vi.fn().mockResolvedValue(undefined),
    stopHeartbeat: vi.fn().mockResolvedValue(undefined),
    closeServiceBus: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('graceful-shutdown', () => {
  it('should shutdown cleanly when no commands running', async () => {
    const deps = createDeps();
    const shutdown = new GracefulShutdown(deps);

    await shutdown.execute();

    expect(deps.stopAcceptingCommands).toHaveBeenCalled();
    expect(deps.stopHeartbeat).toHaveBeenCalled();
    expect(deps.closeServiceBus).toHaveBeenCalled();
  });

  it('should wait for running command to complete', async () => {
    const deps = createDeps({
      hasRunningCommand: vi.fn().mockReturnValue(true),
      waitForCommandCompletion: vi.fn().mockResolvedValue(true),
    });
    const shutdown = new GracefulShutdown(deps);

    await shutdown.execute();

    expect(deps.waitForCommandCompletion).toHaveBeenCalledWith(60000);
    expect(deps.killRunningCommand).not.toHaveBeenCalled();
    expect(deps.stopHeartbeat).toHaveBeenCalled();
  });

  it('should kill command that does not complete within timeout', async () => {
    const deps = createDeps({
      hasRunningCommand: vi.fn().mockReturnValue(true),
      waitForCommandCompletion: vi.fn().mockResolvedValue(false),
    });
    const shutdown = new GracefulShutdown(deps);

    await shutdown.execute();

    expect(deps.killRunningCommand).toHaveBeenCalled();
    expect(deps.stopHeartbeat).toHaveBeenCalled();
  });
});
