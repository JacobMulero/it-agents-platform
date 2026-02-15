import { describe, it, expect } from 'vitest';

describe('agent -> @it-agents/shared', () => {
  it('should import PLATFORM_NAME from shared', async () => {
    const { PLATFORM_NAME } = await import('@it-agents/shared');
    expect(PLATFORM_NAME).toBe('it-agents-platform');
  });
});
