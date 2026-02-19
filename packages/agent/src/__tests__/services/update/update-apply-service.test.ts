import { describe, it, expect, vi } from 'vitest';
import { UpdateApplyService } from '../../../services/update/update-apply-service.js';
import type { UpdateApplyServiceDeps } from '../../../services/update/update-apply-service.js';

function createDeps(overrides: Partial<UpdateApplyServiceDeps> = {}): UpdateApplyServiceDeps {
  return {
    gracefulShutdown: vi.fn().mockResolvedValue(undefined),
    saveState: vi.fn().mockResolvedValue(undefined),
    clearState: vi.fn().mockResolvedValue(undefined),
    runUpdateRunner: vi.fn().mockResolvedValue({ success: true }),
    reportStatus: vi.fn().mockResolvedValue(undefined),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('update-apply-service', () => {
  it('should apply update: shutdown, save state, run runner, report success', async () => {
    const deps = createDeps();
    const service = new UpdateApplyService(deps);

    await service.apply({
      updateId: 'update-1',
      version: '2.0.0',
      previousVersion: '1.0.0',
      packagePath: '/tmp/.it-agents/updates/2.0.0/agent-2.0.0.tar.gz',
    });

    expect(deps.gracefulShutdown).toHaveBeenCalled();
    expect(deps.saveState).toHaveBeenCalledWith(expect.objectContaining({ status: 'applying', target_version: '2.0.0' }));
    expect(deps.runUpdateRunner).toHaveBeenCalled();
    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'success');
    expect(deps.clearState).toHaveBeenCalled();
  });

  it('should report rollback when runner returns rollback', async () => {
    const deps = createDeps({
      runUpdateRunner: vi.fn().mockResolvedValue({ success: false, rolledBack: true, reason: 'health check timeout' }),
    });
    const service = new UpdateApplyService(deps);

    await service.apply({
      updateId: 'update-1',
      version: '2.0.0',
      previousVersion: '1.0.0',
      packagePath: '/tmp/.it-agents/updates/2.0.0/agent-2.0.0.tar.gz',
    });

    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'rollback', 'health check timeout');
  });

  it('should report failed when runner fails completely', async () => {
    const deps = createDeps({
      runUpdateRunner: vi.fn().mockResolvedValue({ success: false, rolledBack: false, reason: 'backup restore failed' }),
    });
    const service = new UpdateApplyService(deps);

    await service.apply({
      updateId: 'update-1',
      version: '2.0.0',
      previousVersion: '1.0.0',
      packagePath: '/tmp/.it-agents/updates/2.0.0/agent-2.0.0.tar.gz',
    });

    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'failed', 'backup restore failed');
  });

  it('should reject when already applying an update', async () => {
    const deps = createDeps({
      runUpdateRunner: vi.fn().mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ success: true }), 100))),
    });
    const service = new UpdateApplyService(deps);

    const first = service.apply({
      updateId: 'update-1',
      version: '2.0.0',
      previousVersion: '1.0.0',
      packagePath: '/tmp/a.tar.gz',
    });

    await expect(
      service.apply({
        updateId: 'update-2',
        version: '2.1.0',
        previousVersion: '2.0.0',
        packagePath: '/tmp/b.tar.gz',
      }),
    ).rejects.toThrow('busy_updating');

    await first;
  });
});
