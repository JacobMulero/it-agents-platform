import { describe, it, expect } from 'vitest';
import { canTransition, type AlertTransition } from '../../../services/alerts/alert-state-machine.js';

describe('alert-state-machine', () => {
  it('should allow active -> resolved', () => {
    expect(canTransition('active', 'resolved')).toBe(true);
  });

  it('should allow resolved -> active (re-fire)', () => {
    expect(canTransition('resolved', 'active')).toBe(true);
  });

  it('should allow active -> acknowledged', () => {
    expect(canTransition('active', 'acknowledged')).toBe(true);
  });

  it('should allow acknowledged -> resolved', () => {
    expect(canTransition('acknowledged', 'resolved')).toBe(true);
  });

  it('should allow active -> suppressed', () => {
    expect(canTransition('active', 'suppressed')).toBe(true);
  });

  it('should allow suppressed -> active (after cooldown)', () => {
    expect(canTransition('suppressed', 'active')).toBe(true);
  });

  it('should NOT allow active -> active (no-op)', () => {
    expect(canTransition('active', 'active')).toBe(false);
  });

  it('should NOT allow resolved -> acknowledged', () => {
    expect(canTransition('resolved', 'acknowledged')).toBe(false);
  });
});
