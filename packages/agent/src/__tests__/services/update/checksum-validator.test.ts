import { describe, it, expect, vi } from 'vitest';
import { ChecksumValidator } from '../../../services/update/checksum-validator.js';
import type { ChecksumValidatorDeps } from '../../../services/update/checksum-validator.js';

function createDeps(overrides: Partial<ChecksumValidatorDeps> = {}): ChecksumValidatorDeps {
  return {
    computeSha256: vi.fn().mockResolvedValue('abc123def456'),
    ...overrides,
  };
}

describe('checksum-validator', () => {
  it('should return true when checksum matches', async () => {
    const deps = createDeps();
    const validator = new ChecksumValidator(deps);

    const result = await validator.validate('/tmp/agent-2.0.0.tar.gz', 'abc123def456');

    expect(result.valid).toBe(true);
    expect(deps.computeSha256).toHaveBeenCalledWith('/tmp/agent-2.0.0.tar.gz');
  });

  it('should return false when checksum does not match', async () => {
    const deps = createDeps();
    const validator = new ChecksumValidator(deps);

    const result = await validator.validate('/tmp/agent-2.0.0.tar.gz', 'wrong-checksum');

    expect(result.valid).toBe(false);
    expect(result.expected).toBe('wrong-checksum');
    expect(result.actual).toBe('abc123def456');
  });
});
