import { createHash } from 'node:crypto';
import type { HardwareInfo } from './hardware-info.js';

/**
 * Generate a deterministic SHA-256 fingerprint from hardware info.
 * Uses hardwareId if available, otherwise falls back to fallbackId.
 */
export function generateFingerprint(info: HardwareInfo): string {
  const identity = info.hardwareId ?? info.fallbackId ?? 'unknown';
  const data = [
    identity,
    info.hostname,
    info.platform,
    info.arch,
    info.macAddress ?? 'no-mac',
  ].join('|');

  return createHash('sha256').update(data).digest('hex');
}
