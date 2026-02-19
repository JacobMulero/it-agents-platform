import { join } from 'node:path';
import type { UpdateNotification, UpdateStatus } from '@it-agents/shared';

export interface UpdateDownloadServiceDeps {
  download: (url: string, destPath: string) => Promise<void>;
  validateChecksum: (filePath: string, expectedSha256: string) => Promise<{ valid: boolean; expected?: string; actual?: string }>;
  reportStatus: (updateId: string, status: UpdateStatus, errorMessage?: string) => Promise<void>;
  deleteFile: (path: string) => Promise<void>;
  getUpdatesDir: () => string;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export class UpdateDownloadService {
  private currentUpdateId: string | null = null;

  constructor(private readonly deps: UpdateDownloadServiceDeps) {}

  async handleUpdateNotification(notification: UpdateNotification): Promise<void> {
    const previousUpdateId = this.currentUpdateId;
    this.currentUpdateId = notification.update_id;

    // If there's an ongoing download for a different update, it's effectively cancelled
    // because we track currentUpdateId and skip reporting for stale updates
    if (previousUpdateId && previousUpdateId !== notification.update_id) {
      this.deps.logger.info('Cancelling previous update', { previousUpdateId, newUpdateId: notification.update_id });
    }

    const destDir = join(this.deps.getUpdatesDir(), notification.version);
    const destPath = join(destDir, `agent-${notification.version}.tar.gz`);

    await this.deps.reportStatus(notification.update_id, 'downloading');

    try {
      await this.deps.download(notification.download_url, destPath);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Unknown download error';
      // Only report if this is still the current update
      if (this.currentUpdateId === notification.update_id) {
        await this.deps.reportStatus(notification.update_id, 'download_failed', msg);
      }
      return;
    }

    // Validate checksum
    const checksumResult = await this.deps.validateChecksum(destPath, notification.checksum_sha256);

    if (!checksumResult.valid) {
      await this.deps.deleteFile(destPath);
      if (this.currentUpdateId === notification.update_id) {
        await this.deps.reportStatus(notification.update_id, 'download_failed', 'checksum mismatch');
      }
      return;
    }

    if (this.currentUpdateId === notification.update_id) {
      await this.deps.reportStatus(notification.update_id, 'downloaded');
    }

    this.deps.logger.info('Update downloaded and validated', { updateId: notification.update_id, version: notification.version });
  }
}
