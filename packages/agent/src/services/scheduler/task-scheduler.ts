import cron from 'node-cron';
import type { ScheduledTask } from '@it-agents/shared';
import { parseSchedule } from './schedule-parser.js';
import type { TaskStore } from './task-store.js';
import type { TaskRunner } from './task-runner.js';

export interface TaskSchedulerDeps {
  store: TaskStore;
  runner: TaskRunner;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface TaskScheduler {
  start(): Promise<void>;
  stop(): void;
  pauseTask(taskId: string): void;
  resumeTask(taskId: string): void;
}

interface ScheduledHandle {
  type: 'interval' | 'timeout' | 'cron';
  timer?: ReturnType<typeof setInterval> | ReturnType<typeof setTimeout>;
  cronJob?: cron.ScheduledTask;
}

export function createTaskScheduler(deps: TaskSchedulerDeps): TaskScheduler {
  const handles = new Map<string, ScheduledHandle>();
  const paused = new Set<string>();

  function registerTask(task: ScheduledTask): void {
    if (!task.enabled) return;

    try {
      const parsed = parseSchedule(task.schedule);

      switch (parsed.type) {
        case 'interval': {
          const timer = setInterval(async () => {
            if (paused.has(task.id)) return;
            await deps.runner.run(task);
          }, parsed.intervalMs);
          handles.set(task.id, { type: 'interval', timer });
          break;
        }
        case 'once': {
          const delay = parsed.date.getTime() - Date.now();
          if (delay <= 0) {
            deps.logger.info(`[scheduler] Task ${task.id} (${task.name}) schedule already passed, skipping`);
            return;
          }
          const timer = setTimeout(async () => {
            if (paused.has(task.id)) return;
            await deps.runner.run(task);
            handles.delete(task.id);
          }, delay);
          handles.set(task.id, { type: 'timeout', timer });
          break;
        }
        case 'cron': {
          const cronJob = cron.schedule(parsed.expression, async () => {
            if (paused.has(task.id)) return;
            await deps.runner.run(task);
          });
          handles.set(task.id, { type: 'cron', cronJob });
          break;
        }
      }
    } catch (err: unknown) {
      deps.logger.error(`[scheduler] Failed to register task ${task.id}:`, err);
    }
  }

  function unregisterAll(): void {
    for (const [, handle] of handles) {
      if (handle.timer) clearInterval(handle.timer as ReturnType<typeof setInterval>);
      if (handle.cronJob) handle.cronJob.stop();
    }
    handles.clear();
  }

  return {
    async start(): Promise<void> {
      const scheduleFile = await deps.store.load();
      deps.logger.info(`[scheduler] Loaded ${scheduleFile.tasks.length} tasks`);

      for (const task of scheduleFile.tasks) {
        registerTask(task);
      }
    },

    stop(): void {
      unregisterAll();
      deps.logger.info('[scheduler] Stopped all tasks');
    },

    pauseTask(taskId: string): void {
      paused.add(taskId);
      deps.logger.info(`[scheduler] Paused task ${taskId}`);
    },

    resumeTask(taskId: string): void {
      paused.delete(taskId);
      deps.logger.info(`[scheduler] Resumed task ${taskId}`);
    },
  };
}
