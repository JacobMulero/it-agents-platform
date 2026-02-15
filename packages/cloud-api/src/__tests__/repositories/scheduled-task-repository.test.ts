import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createScheduledTask,
  findScheduledTaskById,
  listScheduledTasksByAgent,
  updateScheduledTask,
  softDeleteScheduledTask,
  countActiveTasksByAgent,
  insertTaskExecution,
  listTaskExecutions,
} from '../../repositories/scheduled-task-repository.js';

function createMockClient() {
  return {
    query: vi.fn(),
  } as unknown as import('pg').PoolClient;
}

const BASE_TASK = {
  agent_id: 'agent-001',
  tenant_id: 'tenant-001',
  name: 'Disk check',
  prompt: 'Check disk usage',
  prompt_version: 1,
  schedule_type: 'every' as const,
  schedule_value: '5 minutes',
  timeout_seconds: 60,
  mode: 'analysis' as const,
  model: 'fast' as const,
  max_retries: 3,
  backoff_base_seconds: 60,
  backoff_cap_seconds: 3600,
};

describe('ScheduledTaskRepository', () => {
  let client: ReturnType<typeof createMockClient>;

  beforeEach(() => {
    client = createMockClient();
    vi.clearAllMocks();
  });

  it('should create a task and return it', async () => {
    const mockRow = { id: 'task-001', ...BASE_TASK, enabled: true, created_at: '2026-02-15' };
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [mockRow] });

    const result = await createScheduledTask(client, BASE_TASK);

    expect(result).toEqual(mockRow);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO scheduled_tasks'),
      expect.arrayContaining(['agent-001', 'tenant-001', 'Disk check', 'Check disk usage']),
    );
  });

  it('should find a task by id', async () => {
    const mockRow = { id: 'task-001', ...BASE_TASK };
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [mockRow] });

    const result = await findScheduledTaskById(client, 'task-001');
    expect(result).toEqual(mockRow);
  });

  it('should return null when task not found', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [] });

    const result = await findScheduledTaskById(client, 'nonexistent');
    expect(result).toBeNull();
  });

  it('should list tasks by agent excluding deleted', async () => {
    const mockRows = [{ id: 'task-001' }, { id: 'task-002' }];
    (client.query as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ rows: [{ total: 2 }] })
      .mockResolvedValueOnce({ rows: mockRows });

    const { rows, total } = await listScheduledTasksByAgent(client, { agentId: 'agent-001' });
    expect(rows).toHaveLength(2);
    expect(total).toBe(2);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('deleted_at IS NULL'),
      expect.any(Array),
    );
  });

  it('should soft delete a task', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rowCount: 1 });

    const result = await softDeleteScheduledTask(client, 'task-001');
    expect(result).toBe(true);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('deleted_at = NOW()'),
      ['task-001'],
    );
  });

  it('should count active tasks by agent', async () => {
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [{ count: 5 }] });

    const count = await countActiveTasksByAgent(client, 'agent-001');
    expect(count).toBe(5);
  });

  it('should insert a task execution', async () => {
    const mockRow = { id: 'exec-001', task_id: 'task-001', status: 'success' };
    (client.query as ReturnType<typeof vi.fn>).mockResolvedValue({ rows: [mockRow] });

    const result = await insertTaskExecution(client, {
      task_id: 'task-001',
      tenant_id: 'tenant-001',
      status: 'success',
      mode: 'analysis',
      model: 'fast',
      prompt_version: 1,
      duration_ms: 250,
      output_preview: 'All good',
    });
    expect(result.status).toBe('success');
  });

  it('should list task executions ordered by run_at DESC', async () => {
    (client.query as ReturnType<typeof vi.fn>)
      .mockResolvedValueOnce({ rows: [{ total: 10 }] })
      .mockResolvedValueOnce({ rows: [{ id: 'e1' }, { id: 'e2' }] });

    const { rows, total } = await listTaskExecutions(client, { taskId: 'task-001' });
    expect(rows).toHaveLength(2);
    expect(total).toBe(10);
    expect(client.query).toHaveBeenCalledWith(
      expect.stringContaining('ORDER BY run_at DESC'),
      expect.any(Array),
    );
  });
});
