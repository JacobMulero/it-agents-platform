import type pg from 'pg';
import cron from 'node-cron';
import {
  createScheduledTask,
  findScheduledTaskById,
  listScheduledTasksByAgent,
  updateScheduledTask,
  softDeleteScheduledTask,
  countActiveTasksByAgent,
  listTaskExecutions,
} from '../repositories/scheduled-task-repository.js';
import type {
  ScheduledTaskRow,
  CreateScheduledTaskData,
  ListScheduledTasksOptions,
  ListExecutionsOptions,
  TaskExecutionRow,
} from '../repositories/scheduled-task-repository.js';
import { withTenantContext } from '../db/tenant-context.js';

const MAX_TASKS_PER_AGENT = 50;

export interface ScheduledTaskServiceDeps {
  pool: pg.Pool;
  publishToServiceBus: (topicName: string, message: Record<string, unknown>) => Promise<void>;
  logger: { info: Function; error: Function; warn: Function };
}

export interface CreateTaskInput {
  agentId: string;
  tenantId: string;
  name: string;
  prompt: string;
  promptVersion?: number;
  scheduleType: 'at' | 'every' | 'cron';
  scheduleValue: string;
  timeoutSeconds?: number;
  mode?: 'analysis' | 'action' | 'maintenance';
  model?: 'fast' | 'standard' | 'deep';
  maxRetries?: number;
  backoffBaseSeconds?: number;
  backoffCapSeconds?: number;
}

type ServiceResult<T> = { error?: string; message?: string } & T;

function validateSchedule(type: string, value: string): string | null {
  switch (type) {
    case 'cron': {
      if (!cron.validate(value)) {
        return 'Invalid cron expression';
      }
      return null;
    }
    case 'every': {
      const match = value.match(/^(\d+)\s+(seconds?|minutes?|hours?)$/i);
      if (!match) {
        return 'Invalid interval format. Expected: "<number> <seconds|minutes|hours>"';
      }
      const num = parseInt(match[1], 10);
      const unit = match[2].toLowerCase().replace(/s$/, '');
      const multipliers: Record<string, number> = { second: 1, minute: 60, hour: 3600 };
      const totalSeconds = num * (multipliers[unit] ?? 1);
      if (totalSeconds < 10) {
        return 'Interval must be at least 10 seconds';
      }
      return null;
    }
    case 'at': {
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return 'Invalid date format. Expected ISO 8601';
      }
      if (date.getTime() <= Date.now()) {
        return 'Date must be in the future';
      }
      return null;
    }
    default:
      return `Unknown schedule type: ${type}`;
  }
}

export async function createTask(
  deps: ScheduledTaskServiceDeps,
  input: CreateTaskInput,
): Promise<ServiceResult<{ task?: ScheduledTaskRow }>> {
  const client = await deps.pool.connect();
  try {
    // Verify agent belongs to tenant
    const agentResult = await client.query(
      'SELECT id FROM agents WHERE id = $1',
      [input.agentId],
    );
    if (agentResult.rows.length === 0) {
      return { error: 'AGENT_NOT_FOUND', message: 'Agent not found' };
    }

    // Check task limit
    const count = await countActiveTasksByAgent(client, input.agentId);
    if (count >= MAX_TASKS_PER_AGENT) {
      return { error: 'TASK_LIMIT_REACHED', message: `Agent has reached the maximum of ${MAX_TASKS_PER_AGENT} active tasks` };
    }

    // Validate schedule
    const scheduleError = validateSchedule(input.scheduleType, input.scheduleValue);
    if (scheduleError) {
      return { error: 'INVALID_SCHEDULE', message: scheduleError };
    }

    const data: CreateScheduledTaskData = {
      agent_id: input.agentId,
      tenant_id: input.tenantId,
      name: input.name,
      prompt: input.prompt,
      prompt_version: input.promptVersion,
      schedule_type: input.scheduleType,
      schedule_value: input.scheduleValue,
      timeout_seconds: input.timeoutSeconds,
      mode: input.mode,
      model: input.model,
      max_retries: input.maxRetries,
      backoff_base_seconds: input.backoffBaseSeconds,
      backoff_cap_seconds: input.backoffCapSeconds,
    };

    const task = await createScheduledTask(client, data);

    // Publish to Service Bus (after persist - at-least-once delivery)
    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'create',
        agent_id: input.agentId,
        tenant_id: input.tenantId,
        task,
      });
    } catch (error) {
      deps.logger.error({ taskId: task.id, error: (error as Error).message }, 'Failed to publish task sync to Service Bus');
    }

    deps.logger.info({ taskId: task.id, agentId: input.agentId }, 'Scheduled task created');
    return { task };
  } finally {
    client.release();
  }
}

export async function getTask(
  deps: ScheduledTaskServiceDeps,
  taskId: string,
): Promise<ScheduledTaskRow | null> {
  const client = await deps.pool.connect();
  try {
    return await findScheduledTaskById(client, taskId);
  } finally {
    client.release();
  }
}

export async function listTasks(
  deps: ScheduledTaskServiceDeps,
  options: ListScheduledTasksOptions,
): Promise<{ rows: ScheduledTaskRow[]; total: number }> {
  const client = await deps.pool.connect();
  try {
    return await listScheduledTasksByAgent(client, options);
  } finally {
    client.release();
  }
}

export async function updateTask(
  deps: ScheduledTaskServiceDeps,
  taskId: string,
  data: Partial<Pick<ScheduledTaskRow, 'name' | 'prompt' | 'prompt_version' | 'schedule_type' | 'schedule_value' | 'timeout_seconds' | 'mode' | 'model' | 'max_retries' | 'backoff_base_seconds' | 'backoff_cap_seconds' | 'enabled'>>,
): Promise<ServiceResult<{ task?: ScheduledTaskRow }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findScheduledTaskById(client, taskId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Task not found' };
    }

    // Validate schedule if schedule fields are being updated
    if (data.schedule_type || data.schedule_value) {
      const type = data.schedule_type ?? existing.schedule_type;
      const value = data.schedule_value ?? existing.schedule_value;
      const scheduleError = validateSchedule(type, value);
      if (scheduleError) {
        return { error: 'INVALID_SCHEDULE', message: scheduleError };
      }
    }

    const task = await updateScheduledTask(client, taskId, data);
    if (!task) {
      return { error: 'NOT_FOUND', message: 'Task not found' };
    }

    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'update',
        agent_id: existing.agent_id,
        tenant_id: existing.tenant_id,
        task,
      });
    } catch (error) {
      deps.logger.error({ taskId, error: (error as Error).message }, 'Failed to publish task update to Service Bus');
    }

    return { task };
  } finally {
    client.release();
  }
}

export async function deleteTask(
  deps: ScheduledTaskServiceDeps,
  taskId: string,
): Promise<ServiceResult<{ deleted?: boolean }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findScheduledTaskById(client, taskId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Task not found' };
    }

    const deleted = await softDeleteScheduledTask(client, taskId);

    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'delete',
        agent_id: existing.agent_id,
        tenant_id: existing.tenant_id,
        task_id: taskId,
      });
    } catch (error) {
      deps.logger.error({ taskId, error: (error as Error).message }, 'Failed to publish task delete to Service Bus');
    }

    return { deleted };
  } finally {
    client.release();
  }
}

export async function pauseTask(
  deps: ScheduledTaskServiceDeps,
  taskId: string,
): Promise<ServiceResult<{ task?: ScheduledTaskRow }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findScheduledTaskById(client, taskId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Task not found' };
    }

    const task = await updateScheduledTask(client, taskId, { enabled: false });

    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'pause',
        agent_id: existing.agent_id,
        tenant_id: existing.tenant_id,
        task_id: taskId,
      });
    } catch (error) {
      deps.logger.error({ taskId, error: (error as Error).message }, 'Failed to publish task pause to Service Bus');
    }

    return { task: task ?? undefined };
  } finally {
    client.release();
  }
}

export async function resumeTask(
  deps: ScheduledTaskServiceDeps,
  taskId: string,
): Promise<ServiceResult<{ task?: ScheduledTaskRow }>> {
  const client = await deps.pool.connect();
  try {
    const existing = await findScheduledTaskById(client, taskId);
    if (!existing) {
      return { error: 'NOT_FOUND', message: 'Task not found' };
    }

    const task = await updateScheduledTask(client, taskId, { enabled: true });

    try {
      await deps.publishToServiceBus('agent-commands', {
        type: 'TASK_SYNC',
        action: 'resume',
        agent_id: existing.agent_id,
        tenant_id: existing.tenant_id,
        task_id: taskId,
      });
    } catch (error) {
      deps.logger.error({ taskId, error: (error as Error).message }, 'Failed to publish task resume to Service Bus');
    }

    return { task: task ?? undefined };
  } finally {
    client.release();
  }
}

export async function listExecutions(
  deps: ScheduledTaskServiceDeps,
  options: ListExecutionsOptions,
): Promise<{ rows: TaskExecutionRow[]; total: number }> {
  const client = await deps.pool.connect();
  try {
    return await listTaskExecutions(client, options);
  } finally {
    client.release();
  }
}
