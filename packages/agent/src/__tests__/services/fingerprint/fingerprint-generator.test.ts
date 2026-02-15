import { describe, it, expect } from 'vitest';
import { generateFingerprint } from '../../../services/fingerprint/fingerprint-generator.js';
import type { HardwareInfo } from '../../../services/fingerprint/hardware-info.js';

describe('fingerprint-generator', () => {
  it('should produce a deterministic 64-char hex SHA-256 hash', () => {
    const info: HardwareInfo = {
      hostname: 'test-host',
      platform: 'linux',
      arch: 'x64',
      hardwareId: 'test-uuid-123',
      fallbackId: null,
      macAddress: '00:11:22:33:44:55',
    };

    const fp1 = generateFingerprint(info);
    const fp2 = generateFingerprint(info);

    expect(fp1).toBe(fp2); // deterministic
    expect(fp1).toMatch(/^[0-9a-f]{64}$/); // SHA-256 hex
  });

  it('should produce different hashes for different inputs', () => {
    const info1: HardwareInfo = {
      hostname: 'host-a',
      platform: 'linux',
      arch: 'x64',
      hardwareId: 'uuid-a',
      fallbackId: null,
      macAddress: '00:11:22:33:44:55',
    };

    const info2: HardwareInfo = {
      hostname: 'host-b',
      platform: 'linux',
      arch: 'x64',
      hardwareId: 'uuid-b',
      fallbackId: null,
      macAddress: '00:11:22:33:44:66',
    };

    expect(generateFingerprint(info1)).not.toBe(generateFingerprint(info2));
  });

  it('should use fallbackId when hardwareId is null', () => {
    const info: HardwareInfo = {
      hostname: 'test-host',
      platform: 'linux',
      arch: 'x64',
      hardwareId: null,
      fallbackId: 'fallback-123',
      macAddress: '00:11:22:33:44:55',
    };

    const fp = generateFingerprint(info);
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
  });
});
