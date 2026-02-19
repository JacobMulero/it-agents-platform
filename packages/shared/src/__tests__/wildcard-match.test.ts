import { describe, it, expect } from 'vitest';
import { wildcardMatch } from '../utils/wildcard-match.js';

describe('wildcardMatch', () => {
  it('should match wildcard at end', () => {
    expect(wildcardMatch('check-*', 'check-disk')).toBe(true);
  });

  it('should not match different prefix', () => {
    expect(wildcardMatch('check-*', 'restart-nginx')).toBe(false);
  });

  it('should match star-only pattern to anything', () => {
    expect(wildcardMatch('*', 'anything')).toBe(true);
  });

  it('should match exact string without wildcard', () => {
    expect(wildcardMatch('exact-match', 'exact-match')).toBe(true);
  });

  it('should not match partial exact string', () => {
    expect(wildcardMatch('exact-match', 'exact-match-extra')).toBe(false);
  });

  it('should match wildcard with special regex chars', () => {
    expect(wildcardMatch('service-restart:*', 'service-restart:nginx')).toBe(true);
  });

  it('should handle empty pattern and value', () => {
    expect(wildcardMatch('', '')).toBe(true);
    expect(wildcardMatch('*', '')).toBe(true);
    expect(wildcardMatch('', 'something')).toBe(false);
  });
});
