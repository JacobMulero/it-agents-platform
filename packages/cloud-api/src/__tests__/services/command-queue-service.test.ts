import { describe, it, expect, vi, beforeEach } from 'vitest';
import { enqueueCommand, getPendingCommands } from '../../services/command-queue-service.js';
import type { CommandQueueDeps } from '../../services/command-queue-service.js';
import type { CommandRow } from '../../repositories/command-repository.js';

const baseRow: CommandRow = {
  id: 'cmd-1',
  agent_id: 'agent-1',
  tenant_id: 'tenant-1',
  command: 'hostname',
  status: 'pending',
  idempotency_key: 'idem-1',
  timeout_seconds: 300,
  ttl_seconds: 3600,
  expires_at: '2026-02-16T00:00:00Z',
  output: null,
  exit_code: null,
  error_message: null,
  started_at: null,
  completed_at: null,
  created_at: '2026-02-15T00:00:00Z',
  updated_at: '2026-02-15T00:00:00Z',
};

type QueryRoute = { pattern: string; result: { rows: unknown[]; rowCount: number } };

function createQueryRouter(routes: QueryRoute[]) {
  return vi.fn(async (sql: string) => {
    for (const route of routes) {
      if (sql.includes(route.pattern)) return route.result;
    }
    return { rows: [], rowCount: 0 };
  });
}

function createMockDeps(queryFn: ReturnType<typeof vi.fn>): CommandQueueDeps {
  const mockClient = {
    query: queryFn,
    release: vi.fn(),
  };
  return {
    pool: {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as import('pg').Pool,
    publishToServiceBus: vi.fn(async () => {}),
    logger: { info: vi.fn(), error: vi.fn() },
  };
}

describe('command-queue-service', () => {
  describe('enqueueCommand', () => {
    it('should persist command and publish to Service Bus', async () => {
      const queryFn = createQueryRouter([
        { pattern: 'BEGIN', result: { rows: [], rowCount: 0 } },
        { pattern: 'idempotency_key = $2', result: { rows: [], rowCount: 0 } }, // no existing
        { pattern: 'INSERT INTO commands', result: { rows: [baseRow], rowCount: 1 } },
        { pattern: 'COMMIT', result: { rows: [], rowCount: 0 } },
      ]);
      const deps = createMockDeps(queryFn);

      const result = await enqueueCommand(deps, {
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
        command: 'hostname',
        idempotency_key: 'idem-1',
      });

      expect(result.created).toBe(true);
      expect(result.command).toEqual(baseRow);
      expect(deps.publishToServiceBus).toHaveBeenCalledWith('agent-commands', expect.objectContaining({
        command_id: 'cmd-1',
        agent_id: 'agent-1',
        command: 'hostname',
      }));
    });

    it('should return existing command for duplicate idempotency key', async () => {
      const queryFn = createQueryRouter([
        { pattern: 'BEGIN', result: { rows: [], rowCount: 0 } },
        { pattern: 'idempotency_key = $2', result: { rows: [baseRow], rowCount: 1 } }, // existing found
        { pattern: 'COMMIT', result: { rows: [], rowCount: 0 } },
      ]);
      const deps = createMockDeps(queryFn);

      const result = await enqueueCommand(deps, {
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
        command: 'hostname',
        idempotency_key: 'idem-1',
      });

      expect(result.created).toBe(false);
      expect(result.command).toEqual(baseRow);
      expect(deps.publishToServiceBus).not.toHaveBeenCalled();
    });

    it('should autogenerate idempotency key when not provided', async () => {
      const queryFn = createQueryRouter([
        { pattern: 'BEGIN', result: { rows: [], rowCount: 0 } },
        { pattern: 'idempotency_key = $2', result: { rows: [], rowCount: 0 } },
        { pattern: 'INSERT INTO commands', result: { rows: [{ ...baseRow, idempotency_key: 'auto-uuid' }], rowCount: 1 } },
        { pattern: 'COMMIT', result: { rows: [], rowCount: 0 } },
      ]);
      const deps = createMockDeps(queryFn);

      const result = await enqueueCommand(deps, {
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
        command: 'hostname',
        // No idempotency_key
      });

      expect(result.created).toBe(true);
      // The idempotency key lookup should have been called with an auto-generated UUID
      const idempotencyCall = queryFn.mock.calls.find(
        (c: unknown[]) => (c[0] as string).includes('idempotency_key = $2'),
      );
      expect(idempotencyCall).toBeDefined();
    });

    it('should persist command even if Service Bus publish fails', async () => {
      const queryFn = createQueryRouter([
        { pattern: 'BEGIN', result: { rows: [], rowCount: 0 } },
        { pattern: 'idempotency_key = $2', result: { rows: [], rowCount: 0 } },
        { pattern: 'INSERT INTO commands', result: { rows: [baseRow], rowCount: 1 } },
        { pattern: 'COMMIT', result: { rows: [], rowCount: 0 } },
      ]);
      const deps = createMockDeps(queryFn);
      (deps.publishToServiceBus as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('SB down'));

      const result = await enqueueCommand(deps, {
        agent_id: 'agent-1',
        tenant_id: 'tenant-1',
        command: 'hostname',
        idempotency_key: 'idem-1',
      });

      expect(result.created).toBe(true);
      expect(result.command).toEqual(baseRow);
      expect(deps.logger.error).toHaveBeenCalled();
    });
  });

  describe('getPendingCommands', () => {
    it('should return pending commands FIFO for agent', async () => {
      const row1 = { ...baseRow, id: 'cmd-1', created_at: '2026-02-15T00:00:00Z' };
      const row2 = { ...baseRow, id: 'cmd-2', created_at: '2026-02-15T01:00:00Z' };
      const queryFn = vi.fn().mockResolvedValue({ rows: [row1, row2], rowCount: 2 });
      const deps = createMockDeps(queryFn);

      const result = await getPendingCommands(deps, 'agent-1');

      expect(result).toHaveLength(2);
      expect(result[0].id).toBe('cmd-1');
      expect(result[1].id).toBe('cmd-2');
    });
  });
});
