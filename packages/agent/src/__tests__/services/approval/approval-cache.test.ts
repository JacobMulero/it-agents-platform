import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ApprovalPolicyCache } from '../../../services/approval/approval-cache.js';

describe('approval-cache', () => {
  let cache: ApprovalPolicyCache;
  const mockFs = {
    readFile: vi.fn(),
    writeFile: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    cache = new ApprovalPolicyCache({ fs: mockFs as any, filePath: '/tmp/policy.json' });
  });

  it('should return default critical-only when empty', () => {
    const policy = cache.get();
    expect(policy.mode).toBe('critical-only');
    expect(policy.default_timeout_minutes).toBe(60);
  });

  it('should store and retrieve policy', () => {
    const policy = { mode: 'always-ask' as const, default_timeout_minutes: 30 };
    cache.set(policy);
    expect(cache.get().mode).toBe('always-ask');
  });

  it('should persist to disk on set', async () => {
    mockFs.writeFile.mockResolvedValueOnce(undefined);
    const policy = { mode: 'autonomous' as const, default_timeout_minutes: 60 };
    cache.set(policy);
    await cache.persist();
    expect(mockFs.writeFile).toHaveBeenCalledOnce();
  });

  it('should load from disk', async () => {
    const stored = JSON.stringify({ mode: 'allowlist', allowlist: [{ action: 'check-*', description: 'c' }], default_timeout_minutes: 45 });
    mockFs.readFile.mockResolvedValueOnce(stored);
    await cache.loadFromDisk();
    expect(cache.get().mode).toBe('allowlist');
  });

  it('should keep default if disk read fails', async () => {
    mockFs.readFile.mockRejectedValueOnce(new Error('ENOENT'));
    await cache.loadFromDisk();
    expect(cache.get().mode).toBe('critical-only');
  });
});
