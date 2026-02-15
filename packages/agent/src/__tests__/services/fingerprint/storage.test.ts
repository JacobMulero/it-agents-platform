import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {
  loadFingerprint,
  saveFingerprint,
  isValidFingerprint,
} from '../../../services/fingerprint/storage.js';

describe('fingerprint storage', () => {
  const testDir = path.join(os.tmpdir(), '.it-agents-test-' + process.pid);
  const testFile = path.join(testDir, 'fingerprint');

  beforeEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(testDir)) {
      fs.rmSync(testDir, { recursive: true });
    }
  });

  it('loadFingerprint should return null when file does not exist', () => {
    const result = loadFingerprint(testFile);
    expect(result).toBeNull();
  });

  it('saveFingerprint should create the file with correct content', () => {
    const fp = 'a'.repeat(64);
    saveFingerprint(testFile, fp);
    expect(fs.existsSync(testFile)).toBe(true);
    expect(fs.readFileSync(testFile, 'utf-8').trim()).toBe(fp);
  });

  it('loadFingerprint should return stored fingerprint', () => {
    const fp = 'b'.repeat(64);
    saveFingerprint(testFile, fp);
    const result = loadFingerprint(testFile);
    expect(result).toBe(fp);
  });

  it('loadFingerprint should return null for corrupted fingerprint', () => {
    fs.mkdirSync(testDir, { recursive: true });
    fs.writeFileSync(testFile, 'not-a-valid-fingerprint');
    const result = loadFingerprint(testFile);
    expect(result).toBeNull();
  });

  it('isValidFingerprint should validate 64-char hex strings', () => {
    expect(isValidFingerprint('a'.repeat(64))).toBe(true);
    expect(isValidFingerprint('not-valid')).toBe(false);
    expect(isValidFingerprint('g'.repeat(64))).toBe(false);
    expect(isValidFingerprint('a'.repeat(63))).toBe(false);
  });
});
