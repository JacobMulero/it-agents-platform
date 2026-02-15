import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { generateApiKey } from '../../../services/registration/api-key-generator.js';

describe('api-key-generator', () => {
  it('should return plain (64 chars hex) and hash (64 chars hex SHA-256)', () => {
    const { plain, hash } = generateApiKey();

    // 32 bytes hex = 64 chars
    expect(plain).toHaveLength(64);
    expect(plain).toMatch(/^[0-9a-f]{64}$/);

    // SHA-256 hex = 64 chars
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);

    // Verify hash matches plain
    const expectedHash = crypto.createHash('sha256').update(plain).digest('hex');
    expect(hash).toBe(expectedHash);
  });

  it('should generate different keys each time', () => {
    const key1 = generateApiKey();
    const key2 = generateApiKey();

    expect(key1.plain).not.toBe(key2.plain);
    expect(key1.hash).not.toBe(key2.hash);
  });
});
