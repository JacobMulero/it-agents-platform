import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface IKeystoreAdapter {
  save(key: string, value: string): Promise<void>;
  load(key: string): Promise<string | null>;
  exists(key: string): Promise<boolean>;
}

export class CredentialsCorruptedError extends Error {
  constructor(key: string) {
    super(`Credentials corrupted for key: ${key}`);
    this.name = 'CredentialsCorruptedError';
  }
}

interface EncryptedPayload {
  iv: string;
  authTag: string;
  salt: string;
  data: string;
}

export class FileKeystoreAdapter implements IKeystoreAdapter {
  constructor(
    private readonly basePath: string,
    private readonly fingerprint: string,
  ) {}

  private getFilePath(key: string): string {
    return path.join(this.basePath, `${key}.enc`);
  }

  private deriveKey(salt: Buffer): Buffer {
    return crypto.pbkdf2Sync(this.fingerprint, salt, 100_000, 32, 'sha256');
  }

  async save(key: string, value: string): Promise<void> {
    const salt = crypto.randomBytes(16);
    const derivedKey = this.deriveKey(salt);
    const iv = crypto.randomBytes(12);

    const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
    const encrypted = Buffer.concat([cipher.update(value, 'utf-8'), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const payload: EncryptedPayload = {
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      salt: salt.toString('hex'),
      data: encrypted.toString('hex'),
    };

    fs.mkdirSync(this.basePath, { recursive: true, mode: 0o700 });
    fs.writeFileSync(this.getFilePath(key), JSON.stringify(payload), { mode: 0o600 });
  }

  async load(key: string): Promise<string | null> {
    const filePath = this.getFilePath(key);
    if (!fs.existsSync(filePath)) return null;

    try {
      const raw = fs.readFileSync(filePath, 'utf-8');
      const payload: EncryptedPayload = JSON.parse(raw);

      const salt = Buffer.from(payload.salt, 'hex');
      const derivedKey = this.deriveKey(salt);
      const iv = Buffer.from(payload.iv, 'hex');
      const authTag = Buffer.from(payload.authTag, 'hex');
      const encrypted = Buffer.from(payload.data, 'hex');

      const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
      decipher.setAuthTag(authTag);
      const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);

      return decrypted.toString('utf-8');
    } catch {
      throw new CredentialsCorruptedError(key);
    }
  }

  async exists(key: string): Promise<boolean> {
    return fs.existsSync(this.getFilePath(key));
  }
}

export function createKeystoreAdapter(
  basePath: string,
  fingerprint: string,
): IKeystoreAdapter {
  // Future: try native keystore first, fallback to file
  return new FileKeystoreAdapter(basePath, fingerprint);
}
