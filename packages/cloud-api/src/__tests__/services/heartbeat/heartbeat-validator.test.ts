import { describe, it, expect } from 'vitest';
import { validateTimestamp } from '../../../services/heartbeat/heartbeat-validator.js';

describe('heartbeat-validator', () => {
  it('should accept normal timestamp without warning', () => {
    const now = new Date('2026-02-15T12:00:00Z');
    const timestamp = new Date('2026-02-15T11:59:58Z').toISOString();

    const result = validateTimestamp(timestamp, now);

    expect(result.valid).toBe(true);
    expect(result.adjustedTimestamp).toBe(timestamp);
    expect(result.warning).toBeUndefined();
  });

  it('should detect clock skew and adjust to now', () => {
    const now = new Date('2026-02-15T12:00:00Z');
    const futureTimestamp = new Date('2026-02-15T12:00:10Z').toISOString(); // +10s

    const result = validateTimestamp(futureTimestamp, now);

    expect(result.valid).toBe(true);
    expect(result.adjustedTimestamp).toBe(now.toISOString());
    expect(result.warning).toBe('CLOCK_SKEW');
  });

  it('should detect stale heartbeat but still process', () => {
    const now = new Date('2026-02-15T12:00:00Z');
    const staleTimestamp = new Date('2026-02-15T11:54:00Z').toISOString(); // -6 min

    const result = validateTimestamp(staleTimestamp, now);

    expect(result.valid).toBe(true);
    expect(result.adjustedTimestamp).toBe(staleTimestamp);
    expect(result.warning).toBe('STALE_HEARTBEAT');
  });
});
