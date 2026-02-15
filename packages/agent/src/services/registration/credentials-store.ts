import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface StoredCredentials {
  agent_id: string;
  api_key: string;
  tenant_id: string;
  name: string;
}

interface EncryptedPayload {
  iv: string;
  authTag: string;
  salt: string;
  data: string;
}

function deriveKey(fingerprint: string, salt: Buffer): Buffer {
  return crypto.pbkdf2Sync(fingerprint, salt, 100_000, 32, 'sha256');
}

export function saveCredentials(
  filePath: string,
  credentials: StoredCredentials,
  fingerprint: string,
): void {
  const salt = crypto.randomBytes(16);
  const key = deriveKey(fingerprint, salt);
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const plaintext = JSON.stringify(credentials);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf-8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  const payload: EncryptedPayload = {
    iv: iv.toString('hex'),
    authTag: authTag.toString('hex'),
    salt: salt.toString('hex'),
    data: encrypted.toString('hex'),
  };

  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  fs.writeFileSync(filePath, JSON.stringify(payload), { mode: 0o600 });
}

export function loadCredentials(
  filePath: string,
  fingerprint: string,
): StoredCredentials {
  const raw = fs.readFileSync(filePath, 'utf-8');
  const payload: EncryptedPayload = JSON.parse(raw);

  const salt = Buffer.from(payload.salt, 'hex');
  const key = deriveKey(fingerprint, salt);
  const iv = Buffer.from(payload.iv, 'hex');
  const authTag = Buffer.from(payload.authTag, 'hex');
  const encrypted = Buffer.from(payload.data, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);

  return JSON.parse(decrypted.toString('utf-8'));
}

export function credentialsExist(filePath: string): boolean {
  return fs.existsSync(filePath);
}
