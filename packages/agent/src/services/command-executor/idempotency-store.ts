export interface IdempotencyStore {
  has(key: string): boolean;
  add(key: string): void;
  cleanup(): void;
}

interface StoreEntry {
  key: string;
  addedAt: number;
}

export function createIdempotencyStore(ttlMs: number = 24 * 60 * 60 * 1000): IdempotencyStore {
  const entries = new Map<string, StoreEntry>();

  function has(key: string): boolean {
    const entry = entries.get(key);
    if (!entry) return false;

    if (Date.now() - entry.addedAt > ttlMs) {
      entries.delete(key);
      return false;
    }
    return true;
  }

  function add(key: string): void {
    entries.set(key, { key, addedAt: Date.now() });
  }

  function cleanup(): void {
    const now = Date.now();
    for (const [key, entry] of entries) {
      if (now - entry.addedAt > ttlMs) {
        entries.delete(key);
      }
    }
  }

  return { has, add, cleanup };
}
