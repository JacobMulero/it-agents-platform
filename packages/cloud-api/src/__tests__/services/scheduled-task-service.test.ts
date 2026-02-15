import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  createTask,
  getTask,
  listTasks,
  updateTask,
  deleteTask,
  pauseTask,
  resumeTask,
  listExecutions,
} from '../../services/scheduled-task-service.js';
import type { ScheduledTaskServiceDeps } from '../../services/scheduled-task-service.js';
import type { ScheduledTaskRow, TaskExecutionRow } from '../../repositories/scheduled-task-repository.js';

const BASE_ROW: ScheduledTaskRow = {
  id: 'task-001',
  agent_id: 'agent-001',
  tenant_id: 'tenant-001',
  name: 'Disk check',
  prompt: 'Check disk usage',
  prompt_version: 1,
  schedule_type: 'every',
  schedule_value: '5 minutes',
  timeout_seconds: 300,
  mode: 'analysis',
  model: 'fast',
  max_retries: 3,
  backoff_base_seconds: 60,
  backoff_cap_seconds: 3600,
  enabled: true,
  created_at: '2026-02-15T00:00:00Z',
  updated_at: '2026-02-15T00:00:00Z',
  deleted_at: null,
};

function createMockDeps(): ScheduledTaskServiceDeps {
  const mockClient = {
    query: vi.fn().mockResolvedValue({ rows: [{ id: 'agent-001' }] }),
    release: vi.fn(),
  };
  return {
    pool: {
      connect: vi.fn().mockResolvedValue(mockClient),
    } as unknown as import('pg').Pool,
    publishToServiceBus: vi.fn(async () => {}),
    logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
  };
}

// Mock the repository module
vi.mock('../../repositories/scheduled-task-repository.js', () => ({
  createScheduledTask: vi.fn(),
  findScheduledTaskById: vi.fn(),
  listScheduledTasksByAgent: vi.fn(),
  updateScheduledTask: vi.fn(),
  softDeleteScheduledTask: vi.fn(),
  countActiveTasksByAgent: vi.fn(),
  insertTaskExecution: vi.fn(),
  listTaskExecutions: vi.fn(),
}));

import {
  createScheduledTask,
  findScheduledTaskById,
  listScheduledTasksByAgent,
  updateScheduledTask as updateScheduledTaskRepo,
  softDeleteScheduledTask,
  countActiveTasksByAgent,
  listTaskExecutions as listTaskExecutionsRepo,
} from '../../repositories/scheduled-task-repository.js';

describe('ScheduledTaskService', () => {
  let deps: ScheduledTaskServiceDeps;

  beforeEach(() => {
    deps = createMockDeps();
    vi.clearAllMocks();
  });

  describe('createTask', () => {
    it('should create task, persist in DB and publish to Service Bus', async () => {
      (countActiveTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(5);
      (createScheduledTask as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);

      const result = await createTask(deps, {
        agentId: 'agent-001',
        tenantId: 'tenant-001',
        name: 'Disk check',
        prompt: 'Check disk usage',
        scheduleType: 'every',
        scheduleValue: '5 minutes',
      });

      expect(result.task).toEqual(BASE_ROW);
      expect(createScheduledTask).toHaveBeenCalled();
      expect(deps.publishToServiceBus).toHaveBeenCalledWith(
        'agent-commands',
        expect.objectContaining({ type: 'TASK_SYNC', action: 'create' }),
      );
    });

    it('should reject when agent has 50 active tasks', async () => {
      (countActiveTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(50);

      const result = await createTask(deps, {
        agentId: 'agent-001',
        tenantId: 'tenant-001',
        name: 'Too many',
        prompt: 'Check something',
        scheduleType: 'every',
        scheduleValue: '5 minutes',
      });

      expect(result.error).toBe('TASK_LIMIT_REACHED');
      expect(createScheduledTask).not.toHaveBeenCalled();
    });

    it('should reject invalid cron expression', async () => {
      (countActiveTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(0);

      const result = await createTask(deps, {
        agentId: 'agent-001',
        tenantId: 'tenant-001',
        name: 'Bad cron',
        prompt: 'Check something',
        scheduleType: 'cron',
        scheduleValue: 'invalid-cron',
      });

      expect(result.error).toBe('INVALID_SCHEDULE');
    });

    it('should reject every interval below 10 seconds', async () => {
      (countActiveTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(0);

      const result = await createTask(deps, {
        agentId: 'agent-001',
        tenantId: 'tenant-001',
        name: 'Too fast',
        prompt: 'Check something',
        scheduleType: 'every',
        scheduleValue: '5 seconds',
      });

      expect(result.error).toBe('INVALID_SCHEDULE');
    });

    it('should reject at schedule in the past', async () => {
      (countActiveTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue(0);

      const result = await createTask(deps, {
        agentId: 'agent-001',
        tenantId: 'tenant-001',
        name: 'Past task',
        prompt: 'Check something',
        scheduleType: 'at',
        scheduleValue: '2020-01-01T00:00:00Z',
      });

      expect(result.error).toBe('INVALID_SCHEDULE');
    });

    it('should reject when agent not found in tenant', async () => {
      // Override the mock client to return empty for agent lookup
      const mockClient = {
        query: vi.fn().mockResolvedValue({ rows: [] }),
        release: vi.fn(),
      };
      deps.pool = {
        connect: vi.fn().mockResolvedValue(mockClient),
      } as unknown as import('pg').Pool;

      const result = await createTask(deps, {
        agentId: 'nonexistent',
        tenantId: 'tenant-001',
        name: 'Test',
        prompt: 'Check something',
        scheduleType: 'every',
        scheduleValue: '5 minutes',
      });

      expect(result.error).toBe('AGENT_NOT_FOUND');
    });
  });

  describe('getTask', () => {
    it('should return task by id', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);

      const result = await getTask(deps, 'task-001');
      expect(result).toEqual(BASE_ROW);
    });

    it('should return null when task not found', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await getTask(deps, 'nonexistent');
      expect(result).toBeNull();
    });
  });

  describe('listTasks', () => {
    it('should return paginated list of tasks', async () => {
      (listScheduledTasksByAgent as ReturnType<typeof vi.fn>).mockResolvedValue({
        rows: [BASE_ROW],
        total: 1,
      });

      const result = await listTasks(deps, { agentId: 'agent-001' });
      expect(result.rows).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });

  describe('pauseTask', () => {
    it('should set enabled=false and publish to Service Bus', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);
      (updateScheduledTaskRepo as ReturnType<typeof vi.fn>).mockResolvedValue({ ...BASE_ROW, enabled: false });

      const result = await pauseTask(deps, 'task-001');

      expect(result.task?.enabled).toBe(false);
      expect(deps.publishToServiceBus).toHaveBeenCalledWith(
        'agent-commands',
        expect.objectContaining({ type: 'TASK_SYNC', action: 'pause' }),
      );
    });

    it('should return NOT_FOUND when task does not exist', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await pauseTask(deps, 'nonexistent');
      expect(result.error).toBe('NOT_FOUND');
    });
  });

  describe('resumeTask', () => {
    it('should set enabled=true and publish to Service Bus', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue({ ...BASE_ROW, enabled: false });
      (updateScheduledTaskRepo as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);

      const result = await resumeTask(deps, 'task-001');

      expect(result.task?.enabled).toBe(true);
      expect(deps.publishToServiceBus).toHaveBeenCalledWith(
        'agent-commands',
        expect.objectContaining({ type: 'TASK_SYNC', action: 'resume' }),
      );
    });
  });

  describe('deleteTask', () => {
    it('should soft delete and publish to Service Bus', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);
      (softDeleteScheduledTask as ReturnType<typeof vi.fn>).mockResolvedValue(true);

      const result = await deleteTask(deps, 'task-001');

      expect(result.deleted).toBe(true);
      expect(deps.publishToServiceBus).toHaveBeenCalledWith(
        'agent-commands',
        expect.objectContaining({ type: 'TASK_SYNC', action: 'delete' }),
      );
    });

    it('should return NOT_FOUND when task does not exist', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(null);

      const result = await deleteTask(deps, 'nonexistent');
      expect(result.error).toBe('NOT_FOUND');
    });
  });

  describe('updateTask', () => {
    it('should update task fields and publish to Service Bus', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);
      (updateScheduledTaskRepo as ReturnType<typeof vi.fn>).mockResolvedValue({
        ...BASE_ROW,
        name: 'Updated name',
        prompt_version: 2,
      });

      const result = await updateTask(deps, 'task-001', { name: 'Updated name', prompt_version: 2 });

      expect(result.task?.name).toBe('Updated name');
      expect(deps.publishToServiceBus).toHaveBeenCalledWith(
        'agent-commands',
        expect.objectContaining({ type: 'TASK_SYNC', action: 'update' }),
      );
    });

    it('should validate schedule when schedule fields change', async () => {
      (findScheduledTaskById as ReturnType<typeof vi.fn>).mockResolvedValue(BASE_ROW);

      const result = await updateTask(deps, 'task-001', {
        schedule_type: 'cron',
        schedule_value: 'not-valid',
      });

      expect(result.error).toBe('INVALID_SCHEDULE');
    });
  });

  describe('listExecutions', () => {
    it('should return paginated execution history', async () => {
      const mockExec: TaskExecutionRow = {
        id: 'exec-001',
        task_id: 'task-001',
        tenant_id: 'tenant-001',
        status: 'success',
        mode: 'analysis',
        model: 'fast',
        prompt_version: 1,
        duration_ms: 250,
        output_preview: 'All good',
        run_at: '2026-02-15T00:00:00Z',
      };
      (listTaskExecutionsRepo as ReturnType<typeof vi.fn>).mockResolvedValue({
        rows: [mockExec],
        total: 1,
      });

      const result = await listExecutions(deps, { taskId: 'task-001' });
      expect(result.rows).toHaveLength(1);
      expect(result.total).toBe(1);
    });
  });
});
