import { describe, it, expect, vi } from 'vitest';
import {
  createCommand,
  findCommandById,
  findCommandByIdempotencyKey,
  findPendingCommandsByAgent,
  updateCommandStatus,
  expirePendingCommands,
} from '../../repositories/command-repository.js';
import type { CommandRow } from '../../repositories/command-repository.js';

function mockClient(queryFn: ReturnType<typeof vi.fn>) {
  return { query: queryFn } as unknown as import('pg').PoolClient;
}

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

describe('command-repository', () => {
  it('should insert a command and return it with all fields', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rows: [baseRow], rowCount: 1 });
    const client = mockClient(queryFn);

    const result = await createCommand(client, {
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      command: 'hostname',
      idempotency_key: 'idem-1',
    });

    expect(result).toEqual(baseRow);
    expect(queryFn).toHaveBeenCalledTimes(1);
    const sql = queryFn.mock.calls[0][0] as string;
    expect(sql).toContain('INSERT INTO commands');
    expect(sql).toContain('RETURNING *');
  });

  it('should find a command by id', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rows: [baseRow], rowCount: 1 });
    const client = mockClient(queryFn);

    const result = await findCommandById(client, 'cmd-1');

    expect(result).toEqual(baseRow);
    expect(queryFn.mock.calls[0][1]).toEqual(['cmd-1']);
  });

  it('should return null when command not found by id', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rows: [], rowCount: 0 });
    const client = mockClient(queryFn);

    const result = await findCommandById(client, 'nonexistent');

    expect(result).toBeNull();
  });

  it('should find command by idempotency key', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rows: [baseRow], rowCount: 1 });
    const client = mockClient(queryFn);

    const result = await findCommandByIdempotencyKey(client, 'tenant-1', 'idem-1');

    expect(result).toEqual(baseRow);
    expect(queryFn.mock.calls[0][1]).toEqual(['tenant-1', 'idem-1']);
  });

  it('should return pending commands for agent ordered FIFO', async () => {
    const row1 = { ...baseRow, id: 'cmd-1', created_at: '2026-02-15T00:00:00Z' };
    const row2 = { ...baseRow, id: 'cmd-2', created_at: '2026-02-15T01:00:00Z' };
    const queryFn = vi.fn().mockResolvedValue({ rows: [row1, row2], rowCount: 2 });
    const client = mockClient(queryFn);

    const result = await findPendingCommandsByAgent(client, 'agent-1');

    expect(result).toHaveLength(2);
    expect(result[0].id).toBe('cmd-1');
    expect(result[1].id).toBe('cmd-2');
    const sql = queryFn.mock.calls[0][0] as string;
    expect(sql).toContain('ORDER BY created_at ASC');
    expect(sql).toContain("status = 'pending'");
  });

  it('should update command status', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rowCount: 1 });
    const client = mockClient(queryFn);

    const result = await updateCommandStatus(client, 'cmd-1', 'running');

    expect(result).toBe(true);
    expect(queryFn.mock.calls[0][1]).toEqual(['cmd-1', 'running']);
  });

  it('should expire pending commands with past expires_at', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rowCount: 3 });
    const client = mockClient(queryFn);

    const result = await expirePendingCommands(client);

    expect(result).toBe(3);
    const sql = queryFn.mock.calls[0][0] as string;
    expect(sql).toContain("status = 'expired'");
    expect(sql).toContain("status = 'pending'");
    expect(sql).toContain('expires_at < NOW()');
  });

  it('should use default timeout and ttl when not provided', async () => {
    const queryFn = vi.fn().mockResolvedValue({ rows: [baseRow], rowCount: 1 });
    const client = mockClient(queryFn);

    await createCommand(client, {
      agent_id: 'agent-1',
      tenant_id: 'tenant-1',
      command: 'hostname',
    });

    const params = queryFn.mock.calls[0][1] as unknown[];
    expect(params[3]).toBe(300); // default timeout
    expect(params[4]).toBe(3600); // default ttl
    expect(params[5]).toBeNull(); // no idempotency_key
  });
});
