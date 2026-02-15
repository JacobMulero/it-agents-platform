import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  FileKeystoreAdapter,
  createKeystoreAdapter,
  CredentialsCorruptedError,
} from '../../../services/security/keystore-adapter.js';

const TEST_DIR = path.join(os.tmpdir(), `it-agents-keystore-test-${process.pid}`);
const FINGERPRINT = 'a'.repeat(64);

describe('FileKeystoreAdapter', () => {
  let adapter: FileKeystoreAdapter;

  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true });
    adapter = new FileKeystoreAdapter(TEST_DIR, FINGERPRINT);
  });

  afterEach(() => {
    if (fs.existsSync(TEST_DIR)) fs.rmSync(TEST_DIR, { recursive: true });
  });

  it('should save and load a value', async () => {
    await adapter.save('api_key', 'my-secret-key');

    const loaded = await adapter.load('api_key');
    expect(loaded).toBe('my-secret-key');
  });

  it('should save and load JSON object as string', async () => {
    const creds = JSON.stringify({ agent_id: 'id-1', api_key: 'key-1' });
    await adapter.save('credentials', creds);

    const loaded = await adapter.load('credentials');
    expect(loaded).toBe(creds);
  });

  it('should throw CredentialsCorruptedError for corrupted file', async () => {
    await adapter.save('api_key', 'my-secret-key');

    // Corrupt the file
    const filePath = path.join(TEST_DIR, 'api_key.enc');
    fs.writeFileSync(filePath, 'corrupted-data');

    await expect(adapter.load('api_key')).rejects.toThrow(CredentialsCorruptedError);
  });

  it('should return null for non-existent key', async () => {
    const loaded = await adapter.load('nonexistent');
    expect(loaded).toBeNull();
  });

  it('should report existence correctly', async () => {
    expect(await adapter.exists('api_key')).toBe(false);
    await adapter.save('api_key', 'val');
    expect(await adapter.exists('api_key')).toBe(true);
  });
});

describe('createKeystoreAdapter', () => {
  it('should return FileKeystoreAdapter as fallback', () => {
    const adapter = createKeystoreAdapter(TEST_DIR, FINGERPRINT);
    expect(adapter).toBeInstanceOf(FileKeystoreAdapter);
  });
});
