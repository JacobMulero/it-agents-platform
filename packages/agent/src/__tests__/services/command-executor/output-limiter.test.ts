import { describe, it, expect } from 'vitest';
import { limitOutput } from '../../../services/command-executor/output-limiter.js';

describe('output-limiter', () => {
  it('should not truncate output under limit', () => {
    const output = 'hello world';
    expect(limitOutput(output, 1024)).toBe(output);
  });

  it('should truncate output over limit with indicator', () => {
    const output = 'a'.repeat(2000);
    const result = limitOutput(output, 100);
    expect(result.length).toBeLessThan(output.length);
    expect(result).toContain('[OUTPUT TRUNCATED');
    expect(result).toContain('100 bytes');
  });

  it('should handle exact limit size', () => {
    const output = 'a'.repeat(100);
    expect(limitOutput(output, 100)).toBe(output);
  });
});
