import { dirname } from 'node:path';

export interface DownloadClientDeps {
  httpGet: (url: string) => Promise<{ statusCode: number; body: Buffer }>;
  writeFile: (path: string, data: Buffer) => Promise<void>;
  mkdirp: (dir: string) => Promise<void>;
}

export class DownloadClient {
  constructor(private readonly deps: DownloadClientDeps) {}

  async download(url: string, destPath: string): Promise<void> {
    const dir = dirname(destPath);
    await this.deps.mkdirp(dir);

    const response = await this.deps.httpGet(url);

    if (response.statusCode !== 200) {
      throw new Error(`Download failed: HTTP ${response.statusCode}`);
    }

    await this.deps.writeFile(destPath, response.body);
  }
}
