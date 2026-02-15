import path from 'node:path';
import os from 'node:os';
import { getHardwareInfo } from './hardware-info.js';
import { generateFingerprint } from './fingerprint-generator.js';
import { loadFingerprint, saveFingerprint } from './storage.js';

const DEFAULT_FINGERPRINT_PATH = path.join(
  os.homedir(),
  '.it-agents',
  'fingerprint',
);

/**
 * Get or create a persistent device fingerprint.
 * Reads from disk if available, generates and saves if not.
 */
export async function getOrCreateFingerprint(
  filePath: string = DEFAULT_FINGERPRINT_PATH,
): Promise<string> {
  const stored = loadFingerprint(filePath);
  if (stored) {
    return stored;
  }

  const info = await getHardwareInfo();
  const fingerprint = generateFingerprint(info);
  saveFingerprint(filePath, fingerprint);

  return fingerprint;
}

export { getHardwareInfo, getMacAddress } from './hardware-info.js';
export type { HardwareInfo } from './hardware-info.js';
export { generateFingerprint } from './fingerprint-generator.js';
export {
  loadFingerprint,
  saveFingerprint,
  isValidFingerprint,
} from './storage.js';
