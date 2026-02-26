import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type pg from 'pg';
import { processHeartbeat } from '../../../services/heartbeat/heartbeat-processor.js';
import type {
  HeartbeatMessage,
  HeartbeatProcessorDeps,
} from '../../../services/heartbeat/heartbeat-processor.js';
import { appEvents } from '../../../events/event-emitter.js';
import type { AgentStatusChangedEvent } from '../../../events/event-types.js';

const TENANT_ID = '11111111-2222-3333-4444-555555555555';
const AGENT_ID = 'cccccccc-dddd-eeee-ffff-000000000000';

function makeMessage(overrides: Partial<HeartbeatMessage> = {}): HeartbeatMessage {
  return {
    agent_id: AGENT_ID,
    tenant_id: TENANT_ID,
    timestamp: new Date().toISOString(),
    metrics: {
      cpu_percent: 45.2,
      memory_percent: 62.5,
      disk_percent: 55.0,
      network_bytes: 1234567,
      uptime_seconds: 86400,
    },
    ...overrides,
  };
}

function createQueryRouter() {
  const routes: Array<{ pattern: string; result: { rows: unknown[]; rowCount?: number } }> = [];
  const calls: Array<{ text: string; values?: unknown[] }> = [];

  function route(text: string, values?: unknown[]): { rows: unknown[]; rowCount?: number } {
    calls.push({ text, values });

    if (text.startsWith('BEGIN') || text.startsWith('COMMIT') || text.startsWith('ROLLBACK') || text.startsWith('SET LOCAL')) {
      return { rows: [] };
    }

    for (const r of routes) {
      if (text.includes(r.pattern)) return r.result;
    }
    return { rows: [] };
  }

  function add(pattern: string, rows: unknown[], rowCount?: number) {
    routes.push({ pattern, result: { rows, rowCount } });
  }

  return { route, add, calls };
}

function createMocks(router: ReturnType<typeof createQueryRouter>) {
  const client = {
    query: vi.fn(async (text: string, values?: unknown[]) => router.route(text, values)),
    release: vi.fn(),
  } as unknown as pg.PoolClient;

  const pool = {
    query: vi.fn(async (text: string, values?: unknown[]) => router.route(text, values)),
    connect: vi.fn(async () => client),
  } as unknown as pg.Pool;

  const deps: HeartbeatProcessorDeps = {
    pool,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };

  return { client, pool, deps };
}

describe('heartbeat-processor', () => {
  let router: ReturnType<typeof createQueryRouter>;
  let mocks: ReturnType<typeof createMocks>;
  let statusEvents: AgentStatusChangedEvent[];

  beforeEach(() => {
    router = createQueryRouter();
    mocks = createMocks(router);
    statusEvents = [];
    appEvents.on('agent_status_changed', (e) => statusEvents.push(e));
  });

  afterEach(() => {
    appEvents.removeAllListeners();
  });

  it('should update agent to online and emit event when status changes from offline', async () => {
    // getAgentStatus returns offline
    router.add('SELECT status FROM agents WHERE id', [{ status: 'offline' }]);
    // updateHeartbeat returns online
    router.add('UPDATE agents', [{ id: AGENT_ID, tenant_id: TENANT_ID, status: 'online' }]);

    const result = await processHeartbeat(makeMessage(), mocks.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.statusChanged).toBe(true);
    }

    expect(statusEvents).toHaveLength(1);
    expect(statusEvents[0].from).toBe('offline');
    expect(statusEvents[0].to).toBe('online');
  });

  it('should not change status or emit event for agent in maintenance', async () => {
    // Agent in maintenance
    router.add('SELECT status FROM agents WHERE id', [{ status: 'maintenance' }]);
    // updateHeartbeat keeps maintenance
    router.add('UPDATE agents', [{ id: AGENT_ID, tenant_id: TENANT_ID, status: 'maintenance' }]);

    const result = await processHeartbeat(makeMessage(), mocks.deps);

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.statusChanged).toBe(false);
    }

    expect(statusEvents).toHaveLength(0);
  });

  it('should return error for unregistered agent without crashing', async () => {
    // Agent not found
    router.add('SELECT status FROM agents WHERE id', []);

    const result = await processHeartbeat(makeMessage(), mocks.deps);

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.reason).toBe('AGENT_NOT_FOUND');
    }
    expect(mocks.deps.logger.warn).toHaveBeenCalled();
  });

  it('should insert heartbeat metrics into agent_metrics table', async () => {
    router.add('SELECT status FROM agents WHERE id', [{ status: 'online' }]);
    router.add('UPDATE agents', [{ id: AGENT_ID, tenant_id: TENANT_ID, status: 'online' }]);

    await processHeartbeat(makeMessage(), mocks.deps);

    const insertCall = router.calls.find((c) => c.text.includes('INSERT INTO agent_metrics'));
    expect(insertCall).toBeDefined();
    // Should contain cpu_percent and memory_percent metric values
    expect(insertCall!.values).toContain('cpu_percent');
    expect(insertCall!.values).toContain('memory_percent');
  });

  it('should NOT insert metrics when agent is not found', async () => {
    router.add('SELECT status FROM agents WHERE id', []);

    await processHeartbeat(makeMessage(), mocks.deps);

    const insertCall = router.calls.find((c) => c.text.includes('INSERT INTO agent_metrics'));
    expect(insertCall).toBeUndefined();
  });
});
