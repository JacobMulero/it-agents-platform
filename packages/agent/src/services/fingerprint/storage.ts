import fs from 'node:fs';
import path from 'node:path';

const FINGERPRINT_REGEX = /^[0-9a-f]{64}$/;

export function isValidFingerprint(value: string): boolean {
  return FINGERPRINT_REGEX.test(value);
}

export function loadFingerprint(filePath: string): string | null {
  try {
    if (!fs.existsSync(filePath)) {
      return null;
    }

    const content = fs.readFileSync(filePath, 'utf-8').trim();
    if (isValidFingerprint(content)) {
      return content;
    }

    console.warn(
      `[fingerprint] Stored fingerprint at ${filePath} is corrupted, will regenerate`,
    );
    return null;
  } catch {
    return null;
  }
}

export function saveFingerprint(filePath: string, fingerprint: string): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, fingerprint + '\n', { mode: 0o600 });
}
