import { describe, it, expect } from 'vitest';
import { collectOsMetadata } from '../../../services/registration/os-metadata.js';

describe('os-metadata', () => {
  it('should collect OS metadata with required fields', () => {
    const metadata = collectOsMetadata();

    expect(metadata).toHaveProperty('platform');
    expect(metadata).toHaveProperty('arch');
    expect(metadata).toHaveProperty('release');
    expect(metadata).toHaveProperty('hostname');
    expect(metadata).toHaveProperty('cpus');
    expect(metadata).toHaveProperty('totalMemory');
    expect(typeof metadata.platform).toBe('string');
    expect(typeof metadata.cpus).toBe('number');
    expect(metadata.cpus).toBeGreaterThan(0);
    expect(metadata.totalMemory).toBeGreaterThan(0);
  });
});
