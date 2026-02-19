import { describe, it, expect, vi } from 'vitest';
import { DownloadClient } from '../../../services/update/download-client.js';
import type { DownloadClientDeps } from '../../../services/update/download-client.js';

function createDeps(overrides: Partial<DownloadClientDeps> = {}): DownloadClientDeps {
  return {
    httpGet: vi.fn().mockResolvedValue({ statusCode: 200, body: Buffer.from('file-content') }),
    writeFile: vi.fn().mockResolvedValue(undefined),
    mkdirp: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('download-client', () => {
  it('should download file to destination', async () => {
    const deps = createDeps();
    const client = new DownloadClient(deps);

    await client.download('https://releases.example.com/agent-2.0.0.tar.gz', '/tmp/updates/2.0.0/agent.tar.gz');

    expect(deps.httpGet).toHaveBeenCalledWith('https://releases.example.com/agent-2.0.0.tar.gz');
    expect(deps.writeFile).toHaveBeenCalledWith('/tmp/updates/2.0.0/agent.tar.gz', expect.any(Buffer));
  });

  it('should throw on HTTP 404', async () => {
    const deps = createDeps({
      httpGet: vi.fn().mockResolvedValue({ statusCode: 404, body: Buffer.from('') }),
    });
    const client = new DownloadClient(deps);

    await expect(
      client.download('https://example.com/not-found.tar.gz', '/tmp/updates/2.0.0/agent.tar.gz'),
    ).rejects.toThrow('Download failed: HTTP 404');
  });

  it('should create destination directory', async () => {
    const deps = createDeps();
    const client = new DownloadClient(deps);

    await client.download('https://example.com/agent.tar.gz', '/tmp/updates/2.0.0/agent.tar.gz');

    expect(deps.mkdirp).toHaveBeenCalledWith('/tmp/updates/2.0.0');
  });
});
