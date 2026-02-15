import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  saveCredentials,
  loadCredentials,
  credentialsExist,
} from '../../../services/registration/credentials-store.js';
import type { StoredCredentials } from '../../../services/registration/credentials-store.js';

const TEST_DIR = path.join(os.tmpdir(), `it-agents-test-${process.pid}`);
const CREDS_PATH = path.join(TEST_DIR, 'credentials.json');
const FINGERPRINT = 'a'.repeat(64);
const WRONG_FINGERPRINT = 'b'.repeat(64);

const SAMPLE_CREDENTIALS: StoredCredentials = {
  agent_id: '11111111-2222-3333-4444-555555555555',
  api_key: 'test-api-key-plain-value',
  tenant_id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
  name: 'test-agent',
};

describe('credentials-store', () => {
  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true });
    }
  });

  it('should save credentials as encrypted file', () => {
    saveCredentials(CREDS_PATH, SAMPLE_CREDENTIALS, FINGERPRINT);

    expect(fs.existsSync(CREDS_PATH)).toBe(true);

    // File content should NOT be readable as plain JSON
    const raw = fs.readFileSync(CREDS_PATH, 'utf-8');
    expect(() => JSON.parse(raw)).not.toThrow(); // It's JSON with encrypted data
    const parsed = JSON.parse(raw);
    expect(parsed).toHaveProperty('iv');
    expect(parsed).toHaveProperty('authTag');
    expect(parsed).toHaveProperty('data');
    // The actual credentials should not appear in raw form
    expect(raw).not.toContain(SAMPLE_CREDENTIALS.api_key);
  });

  it('should load and decrypt credentials with correct fingerprint', () => {
    saveCredentials(CREDS_PATH, SAMPLE_CREDENTIALS, FINGERPRINT);

    const loaded = loadCredentials(CREDS_PATH, FINGERPRINT);

    expect(loaded).toEqual(SAMPLE_CREDENTIALS);
  });

  it('should throw error when loading with wrong fingerprint', () => {
    saveCredentials(CREDS_PATH, SAMPLE_CREDENTIALS, FINGERPRINT);

    expect(() => loadCredentials(CREDS_PATH, WRONG_FINGERPRINT)).toThrow();
  });

  it('should report existence correctly', () => {
    expect(credentialsExist(CREDS_PATH)).toBe(false);

    saveCredentials(CREDS_PATH, SAMPLE_CREDENTIALS, FINGERPRINT);

    expect(credentialsExist(CREDS_PATH)).toBe(true);
  });
});
