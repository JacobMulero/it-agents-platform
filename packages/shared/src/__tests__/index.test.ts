import { describe, it, expect } from 'vitest';

describe('@it-agents/shared', () => {
  it('should export PLATFORM_NAME constant', async () => {
    const shared = await import('@it-agents/shared');
    expect(shared.PLATFORM_NAME).toBe('it-agents-platform');
  });

  it('should be importable as a module', async () => {
    const shared = await import('@it-agents/shared');
    expect(shared).toBeDefined();
  });
});
