import { describe, it, expect, vi } from 'vitest';
import { UpdateDownloadService } from '../../../services/update/update-download-service.js';
import type { UpdateDownloadServiceDeps } from '../../../services/update/update-download-service.js';

function createDeps(overrides: Partial<UpdateDownloadServiceDeps> = {}): UpdateDownloadServiceDeps {
  return {
    download: vi.fn().mockResolvedValue(undefined),
    validateChecksum: vi.fn().mockResolvedValue({ valid: true }),
    reportStatus: vi.fn().mockResolvedValue(undefined),
    deleteFile: vi.fn().mockResolvedValue(undefined),
    getUpdatesDir: vi.fn().mockReturnValue('/tmp/.it-agents/updates'),
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...overrides,
  };
}

describe('update-download-service', () => {
  it('should download, validate and report downloaded on success', async () => {
    const deps = createDeps();
    const service = new UpdateDownloadService(deps);

    await service.handleUpdateNotification({
      type: 'agent_update',
      update_id: 'update-1',
      version: '2.0.0',
      download_url: 'https://releases.example.com/agent-2.0.0.tar.gz',
      checksum_sha256: 'abc123',
      timestamp: '2026-02-19T10:00:00Z',
    });

    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'downloading');
    expect(deps.download).toHaveBeenCalled();
    expect(deps.validateChecksum).toHaveBeenCalled();
    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'downloaded');
  });

  it('should report download_failed and delete file on checksum mismatch', async () => {
    const deps = createDeps({
      validateChecksum: vi.fn().mockResolvedValue({ valid: false, expected: 'abc', actual: 'xyz' }),
    });
    const service = new UpdateDownloadService(deps);

    await service.handleUpdateNotification({
      type: 'agent_update',
      update_id: 'update-1',
      version: '2.0.0',
      download_url: 'https://releases.example.com/agent-2.0.0.tar.gz',
      checksum_sha256: 'abc',
      timestamp: '2026-02-19T10:00:00Z',
    });

    expect(deps.deleteFile).toHaveBeenCalled();
    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'download_failed', 'checksum mismatch');
  });

  it('should report download_failed on download error', async () => {
    const deps = createDeps({
      download: vi.fn().mockRejectedValue(new Error('Download failed: HTTP 404')),
    });
    const service = new UpdateDownloadService(deps);

    await service.handleUpdateNotification({
      type: 'agent_update',
      update_id: 'update-1',
      version: '2.0.0',
      download_url: 'https://example.com/not-found.tar.gz',
      checksum_sha256: 'abc',
      timestamp: '2026-02-19T10:00:00Z',
    });

    expect(deps.reportStatus).toHaveBeenCalledWith('update-1', 'download_failed', 'Download failed: HTTP 404');
  });

  it('should cancel previous download when new notification arrives', async () => {
    const deps = createDeps({
      download: vi.fn()
        .mockImplementationOnce(() => new Promise((resolve) => setTimeout(resolve, 100)))
        .mockResolvedValueOnce(undefined),
    });
    const service = new UpdateDownloadService(deps);

    // Start first download (will be slow)
    const first = service.handleUpdateNotification({
      type: 'agent_update',
      update_id: 'update-1',
      version: '2.0.0',
      download_url: 'https://example.com/agent-2.0.0.tar.gz',
      checksum_sha256: 'abc',
      timestamp: '2026-02-19T10:00:00Z',
    });

    // Start second download immediately (cancels first)
    const second = service.handleUpdateNotification({
      type: 'agent_update',
      update_id: 'update-2',
      version: '2.1.0',
      download_url: 'https://example.com/agent-2.1.0.tar.gz',
      checksum_sha256: 'def',
      timestamp: '2026-02-19T10:01:00Z',
    });

    await Promise.all([first, second]);

    // Second download should report downloaded
    expect(deps.reportStatus).toHaveBeenCalledWith('update-2', 'downloaded');
  });
});
