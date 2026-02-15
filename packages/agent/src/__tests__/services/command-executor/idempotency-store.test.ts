import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createIdempotencyStore } from '../../../services/command-executor/idempotency-store.js';

describe('idempotency-store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('should return false for unregistered key', () => {
    const store = createIdempotencyStore();
    expect(store.has('unknown')).toBe(false);
  });

  it('should return true after adding key', () => {
    const store = createIdempotencyStore();
    store.add('key-1');
    expect(store.has('key-1')).toBe(true);
  });

  it('should return false after TTL expiry', () => {
    const store = createIdempotencyStore(1000); // 1 second TTL
    store.add('key-1');

    vi.advanceTimersByTime(1001);
    expect(store.has('key-1')).toBe(false);
  });

  it('should cleanup expired keys', () => {
    const store = createIdempotencyStore(1000);
    store.add('key-1');
    store.add('key-2');

    vi.advanceTimersByTime(500);
    store.add('key-3'); // Added later, should survive

    vi.advanceTimersByTime(600); // key-1 and key-2 expired, key-3 still valid
    store.cleanup();

    expect(store.has('key-1')).toBe(false);
    expect(store.has('key-2')).toBe(false);
    expect(store.has('key-3')).toBe(true);
  });
});
