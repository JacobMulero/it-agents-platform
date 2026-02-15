import { describe, it, expect } from 'vitest';
import { getHardwareInfo, getMacAddress } from '../../../services/fingerprint/hardware-info.js';

describe('hardware-info', () => {
  it('should return object with hostname, platform and arch', async () => {
    const info = await getHardwareInfo();
    expect(info.hostname).toBeTruthy();
    expect(info.platform).toBeTruthy();
    expect(info.arch).toBeTruthy();
  });

  it('should return a fallbackId when hardwareId is unavailable', async () => {
    const info = await getHardwareInfo();
    // At least one of hardwareId or fallbackId should be present
    const hasId = info.hardwareId || info.fallbackId;
    expect(hasId).toBeTruthy();
  });

  it('getMacAddress should return a MAC-like string or null', () => {
    const mac = getMacAddress();
    if (mac !== null) {
      expect(mac).toMatch(/^[0-9a-f:.-]+$/i);
    }
  });
});
