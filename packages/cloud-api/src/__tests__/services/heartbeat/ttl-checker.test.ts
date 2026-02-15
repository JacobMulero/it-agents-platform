import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type pg from 'pg';
import { checkExpiredAgents, startTtlChecker } from '../../../services/heartbeat/ttl-checker.js';
import type { TtlCheckerDeps } from '../../../services/heartbeat/ttl-checker.js';
import { appEvents } from '../../../events/event-emitter.js';
import type { AgentStatusChangedEvent } from '../../../events/event-types.js';

const TENANT_ID = '11111111-2222-3333-4444-555555555555';

function createMockPool(queryResult: { rows: unknown[]; rowCount?: number } = { rows: [] }) {
  const queryCalls: Array<{ text: string; values?: unknown[] }> = [];
  const pool = {
    query: vi.fn(async (text: string, values?: unknown[]) => {
      queryCalls.push({ text, values });

      // markAgentOffline UPDATE
      if (text.includes('UPDATE agents SET status')) {
        return { rows: [], rowCount: 1 };
      }

      return queryResult;
    }),
  } as unknown as pg.Pool;

  return { pool, queryCalls };
}

function createDeps(pool: pg.Pool): TtlCheckerDeps {
  return {
    pool,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ttlSeconds: 60,
    checkIntervalMs: 30_000,
  };
}

describe('ttl-checker', () => {
  let statusEvents: AgentStatusChangedEvent[];

  beforeEach(() => {
    statusEvents = [];
    appEvents.on('agent_status_changed', (e) => statusEvents.push(e));
  });

  afterEach(() => {
    appEvents.removeAllListeners();
  });

  it('should mark expired online agents as offline', async () => {
    const { pool } = createMockPool({
      rows: [
        { id: 'agent-1', tenant_id: TENANT_ID, status: 'online' },
      ],
    });
    const deps = createDeps(pool);

    const count = await checkExpiredAgents(deps);

    expect(count).toBe(1);
    expect(statusEvents).toHaveLength(1);
    expect(statusEvents[0].from).toBe('online');
    expect(statusEvents[0].to).toBe('offline');
  });

  it('should not mark agents within TTL', async () => {
    // No expired agents returned
    const { pool } = createMockPool({ rows: [] });
    const deps = createDeps(pool);

    const count = await checkExpiredAgents(deps);

    expect(count).toBe(0);
    expect(statusEvents).toHaveLength(0);
  });

  it('should handle multiple expired agents', async () => {
    const { pool } = createMockPool({
      rows: [
        { id: 'agent-1', tenant_id: TENANT_ID, status: 'online' },
        { id: 'agent-2', tenant_id: TENANT_ID, status: 'busy' },
        { id: 'agent-3', tenant_id: TENANT_ID, status: 'online' },
      ],
    });
    const deps = createDeps(pool);

    const count = await checkExpiredAgents(deps);

    expect(count).toBe(3);
    expect(statusEvents).toHaveLength(3);
    expect(deps.logger.info).toHaveBeenCalledWith(
      expect.objectContaining({ count: 3 }),
      expect.any(String),
    );
  });

  it('should stop interval on stop()', async () => {
    vi.useFakeTimers();
    const { pool } = createMockPool({ rows: [] });
    const deps = { ...createDeps(pool), checkIntervalMs: 100 };

    const checker = startTtlChecker(deps);

    // Advance time to trigger a few checks
    await vi.advanceTimersByTimeAsync(250);

    checker.stop();

    // Record call count and advance more time
    const callCount = (pool.query as ReturnType<typeof vi.fn>).mock.calls.length;
    await vi.advanceTimersByTimeAsync(500);

    // Should not have made more calls after stop
    expect((pool.query as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callCount);

    vi.useRealTimers();
  });
});
