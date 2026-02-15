import { describe, it, expect, vi } from 'vitest';
import { handleResultMessage, startResultHandler } from '../../handlers/command-result-handler.js';
import type { ResultHandlerDeps, ServiceBusClient, ServiceBusReceiver } from '../../handlers/command-result-handler.js';
import type { CommandRow } from '../../repositories/command-repository.js';

const baseCommandRow: CommandRow = {
  id: 'cmd-1',
  agent_id: 'agent-1',
  tenant_id: 'tenant-1',
  command: 'hostname',
  status: 'running',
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

function createDeps(queryRoutes: QueryRoute[]): ResultHandlerDeps {
  const queryFn = createQueryRouter(queryRoutes);
  const mockClient = { query: queryFn, release: vi.fn() };
  return {
    pool: {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as import('pg').Pool,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('command-result-handler', () => {
  describe('handleResultMessage', () => {
    it('should process valid result message', async () => {
      const deps = createDeps([
        { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [baseCommandRow], rowCount: 1 } },
        { pattern: 'UPDATE commands SET', result: { rowCount: 1 } },
      ]);

      await handleResultMessage(
        {
          body: {
            command_id: 'cmd-1',
            agent_id: 'agent-1',
            status: 'success',
            output: 'my-hostname',
            exit_code: 0,
            started_at: '2026-02-15T00:00:00Z',
            completed_at: '2026-02-15T00:00:01Z',
            duration_ms: 1000,
          },
        },
        deps,
      );

      expect(deps.logger.info).toHaveBeenCalled();
    });

    it('should log error for malformed message without crashing', async () => {
      const deps = createDeps([]);

      await handleResultMessage({ body: { invalid: true } }, deps);

      expect(deps.logger.error).toHaveBeenCalled();
    });

    it('should handle null body gracefully', async () => {
      const deps = createDeps([]);

      await handleResultMessage({ body: null }, deps);

      expect(deps.logger.error).toHaveBeenCalled();
    });
  });

  describe('startResultHandler', () => {
    it('should create receiver and subscribe', () => {
      const deps = createDeps([]);
      const mockReceiver: ServiceBusReceiver = {
        subscribe: vi.fn(),
        close: vi.fn(async () => {}),
      };
      const sbClient: ServiceBusClient = {
        createReceiver: vi.fn().mockReturnValue(mockReceiver),
        close: vi.fn(async () => {}),
      };

      const handler = startResultHandler(sbClient, deps);

      expect(sbClient.createReceiver).toHaveBeenCalledWith('agent-responses', 'cloud-response-handler');
      expect(mockReceiver.subscribe).toHaveBeenCalledTimes(1);
      expect(handler.stop).toBeInstanceOf(Function);
    });

    it('should stop receiver on stop()', async () => {
      const deps = createDeps([]);
      const mockReceiver: ServiceBusReceiver = {
        subscribe: vi.fn(),
        close: vi.fn(async () => {}),
      };
      const sbClient: ServiceBusClient = {
        createReceiver: vi.fn().mockReturnValue(mockReceiver),
        close: vi.fn(async () => {}),
      };

      const handler = startResultHandler(sbClient, deps);
      await handler.stop();

      expect(mockReceiver.close).toHaveBeenCalled();
    });
  });
});
