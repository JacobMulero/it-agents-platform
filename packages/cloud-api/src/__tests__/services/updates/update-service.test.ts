import { describe, it, expect, vi } from 'vitest';
import { UpdateService } from '../../../services/updates/update-service.js';
import type { UpdateServiceDeps } from '../../../services/updates/update-service.js';

function createDeps(overrides: Partial<UpdateServiceDeps> = {}): UpdateServiceDeps {
  return {
    findAgent: vi.fn().mockResolvedValue({ id: 'agent-1', status: 'online' }),
    createUpdateRecord: vi.fn().mockResolvedValue({ id: 'update-1' }),
    sendServiceBusMessage: vi.fn().mockResolvedValue(undefined),
    updateStatus: vi.fn().mockResolvedValue(undefined),
    listUpdates: vi.fn().mockResolvedValue([]),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('update-service', () => {
  it('should trigger update for online agent', async () => {
    const deps = createDeps();
    const service = new UpdateService(deps);

    const result = await service.triggerUpdate('tenant-1', 'agent-1', {
      version: '2.0.0',
      downloadUrl: 'https://releases.example.com/agent-2.0.0.tar.gz',
      checksumSha256: 'abc123def456',
    });

    expect(result.updateId).toBe('update-1');
    expect(deps.createUpdateRecord).toHaveBeenCalledWith(
      'tenant-1',
      'agent-1',
      expect.objectContaining({ version: '2.0.0', status: 'notified' }),
    );
    expect(deps.sendServiceBusMessage).toHaveBeenCalledWith(
      'agent-1',
      expect.objectContaining({ type: 'agent_update', version: '2.0.0' }),
    );
  });

  it('should throw when agent not found', async () => {
    const deps = createDeps({ findAgent: vi.fn().mockResolvedValue(null) });
    const service = new UpdateService(deps);

    await expect(
      service.triggerUpdate('tenant-1', 'agent-1', {
        version: '2.0.0',
        downloadUrl: 'https://releases.example.com/agent-2.0.0.tar.gz',
        checksumSha256: 'abc123',
      }),
    ).rejects.toThrow('Agent not found');
  });

  it('should handle bulk update with partial results', async () => {
    const deps = createDeps({
      findAgent: vi.fn()
        .mockResolvedValueOnce({ id: 'agent-1', status: 'online' })
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ id: 'agent-3', status: 'online' }),
      createUpdateRecord: vi.fn()
        .mockResolvedValueOnce({ id: 'update-1' })
        .mockResolvedValueOnce({ id: 'update-3' }),
    });
    const service = new UpdateService(deps);

    const result = await service.triggerBulkUpdate('tenant-1', ['agent-1', 'agent-2', 'agent-3'], {
      version: '2.0.0',
      downloadUrl: 'https://releases.example.com/agent-2.0.0.tar.gz',
      checksumSha256: 'abc123',
    });

    expect(result.results).toHaveLength(3);
    expect(result.results[0].status).toBe('notified');
    expect(result.results[1].status).toBe('failed');
    expect(result.results[2].status).toBe('notified');
  });

  it('should process status report from agent', async () => {
    const deps = createDeps();
    const service = new UpdateService(deps);

    await service.processStatusReport('update-1', 'downloaded');

    expect(deps.updateStatus).toHaveBeenCalledWith('update-1', 'downloaded', undefined);
  });

  it('should throw when bulk update exceeds 100 agents', async () => {
    const deps = createDeps();
    const service = new UpdateService(deps);
    const agentIds = Array.from({ length: 101 }, (_, i) => `agent-${i}`);

    await expect(
      service.triggerBulkUpdate('tenant-1', agentIds, {
        version: '2.0.0',
        downloadUrl: 'https://releases.example.com/agent-2.0.0.tar.gz',
        checksumSha256: 'abc123',
      }),
    ).rejects.toThrow('Bulk update limited to 100 agents');
  });
});
