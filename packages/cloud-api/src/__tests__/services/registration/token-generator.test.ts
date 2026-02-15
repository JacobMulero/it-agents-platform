import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { generateRegistrationToken } from '../../../services/registration/token-generator.js';

describe('token-generator', () => {
  it('should return plain (43 chars base64url) and hash (64 chars hex SHA-256)', () => {
    const { plain, hash } = generateRegistrationToken();

    // base64url of 32 bytes = 43 chars (no padding)
    expect(plain).toHaveLength(43);
    expect(plain).toMatch(/^[A-Za-z0-9_-]+$/);

    // SHA-256 hex = 64 chars
    expect(hash).toHaveLength(64);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);

    // Verify hash matches plain
    const expectedHash = crypto.createHash('sha256').update(plain).digest('hex');
    expect(hash).toBe(expectedHash);
  });

  it('should generate different tokens each time', () => {
    const token1 = generateRegistrationToken();
    const token2 = generateRegistrationToken();

    expect(token1.plain).not.toBe(token2.plain);
    expect(token1.hash).not.toBe(token2.hash);
  });
});
