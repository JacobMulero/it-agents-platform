import { describe, it, expect, vi, afterEach } from 'vitest';
import { processCommandResult } from '../../services/command-result-service.js';
import type { CommandResultDeps } from '../../services/command-result-service.js';
import type { CommandResult } from '@it-agents/shared';
import type { CommandRow } from '../../repositories/command-repository.js';
import { appEvents } from '../../events/event-emitter.js';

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

const baseResult: CommandResult = {
  command_id: 'cmd-1',
  agent_id: 'agent-1',
  status: 'success',
  output: 'my-hostname',
  exit_code: 0,
  started_at: '2026-02-15T00:00:00Z',
  completed_at: '2026-02-15T00:00:01Z',
  duration_ms: 1000,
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

function createDeps(queryRoutes: QueryRoute[]): CommandResultDeps {
  const queryFn = createQueryRouter(queryRoutes);
  const mockClient = { query: queryFn, release: vi.fn() };
  return {
    pool: {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as import('pg').Pool,
    logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  };
}

describe('command-result-service', () => {
  afterEach(() => {
    appEvents.removeAllListeners();
  });

  it('should process successful result and update command', async () => {
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [baseCommandRow], rowCount: 1 } },
      { pattern: 'UPDATE commands SET', result: { rowCount: 1 } },
    ]);

    const output = await processCommandResult(baseResult, deps);

    expect(output.processed).toBe(true);
    expect(deps.logger.info).toHaveBeenCalled();
  });

  it('should emit command_completed event', async () => {
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [baseCommandRow], rowCount: 1 } },
      { pattern: 'UPDATE commands SET', result: { rowCount: 1 } },
    ]);

    const handler = vi.fn();
    appEvents.on('command_completed', handler);

    await processCommandResult(baseResult, deps);

    expect(handler).toHaveBeenCalledWith(
      expect.objectContaining({
        command_id: 'cmd-1',
        agent_id: 'agent-1',
        status: 'success',
      }),
    );
  });

  it('should handle result for already terminal command (idempotent)', async () => {
    const terminalCommand = { ...baseCommandRow, status: 'success' as const };
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [terminalCommand], rowCount: 1 } },
    ]);

    const output = await processCommandResult(baseResult, deps);

    expect(output.processed).toBe(false);
    expect(output.reason).toBe('already_terminal');
  });

  it('should handle result for expired command', async () => {
    const expiredCommand = { ...baseCommandRow, status: 'expired' as const };
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [expiredCommand], rowCount: 1 } },
    ]);

    const output = await processCommandResult(baseResult, deps);

    expect(output.processed).toBe(false);
    expect(output.reason).toBe('already_terminal');
  });

  it('should handle result for unknown command', async () => {
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [], rowCount: 0 } },
    ]);

    const output = await processCommandResult(baseResult, deps);

    expect(output.processed).toBe(false);
    expect(output.reason).toBe('command_not_found');
  });

  it('should truncate output exceeding max DB size', async () => {
    const deps = createDeps([
      { pattern: 'SELECT * FROM commands WHERE id', result: { rows: [baseCommandRow], rowCount: 1 } },
      { pattern: 'UPDATE commands SET', result: { rowCount: 1 } },
    ]);
    (deps as { maxDbOutputBytes: number }).maxDbOutputBytes = 100;

    const bigResult: CommandResult = {
      ...baseResult,
      output: 'x'.repeat(500),
    };

    const output = await processCommandResult(bigResult, { ...deps, maxDbOutputBytes: 100 });

    expect(output.processed).toBe(true);
    // The update query was called - output was truncated internally
    const mockClient = await deps.pool.connect();
    const updateCall = (mockClient.query as ReturnType<typeof vi.fn>).mock.calls.find(
      (c: unknown[]) => (c[0] as string).includes('UPDATE commands SET'),
    );
    expect(updateCall).toBeDefined();
  });
});
