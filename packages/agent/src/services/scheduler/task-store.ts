import path from 'node:path';
import type { ScheduledTask, TaskScheduleFile } from '@it-agents/shared';

export interface TaskStoreDeps {
  dataDir: string;
  fs: {
    readFile: (path: string) => Promise<string>;
    writeFile: (path: string, data: string) => Promise<void>;
    mkdir: (path: string, options?: { recursive?: boolean }) => Promise<void>;
    rename: (oldPath: string, newPath: string) => Promise<void>;
  };
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface TaskStore {
  load(): Promise<TaskScheduleFile>;
  save(file: TaskScheduleFile): Promise<void>;
  getTask(id: string): ScheduledTask | undefined;
  updateTask(id: string, updates: Partial<ScheduledTask>): void;
  getTasks(): ScheduledTask[];
}

const EMPTY_SCHEDULE: TaskScheduleFile = { version: 2, synced_at: null, tasks: [] };
const TASKS_FILENAME = 'tasks.json';

export function createTaskStore(deps: TaskStoreDeps): TaskStore {
  const filePath = path.join(deps.dataDir, TASKS_FILENAME);
  const tmpPath = filePath + '.tmp';
  let tasks: ScheduledTask[] = [];

  return {
    async load(): Promise<TaskScheduleFile> {
      try {
        const raw = await deps.fs.readFile(filePath);
        const parsed: TaskScheduleFile = JSON.parse(raw);
        tasks = parsed.tasks;
        return parsed;
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          tasks = [];
          return { ...EMPTY_SCHEDULE };
        }
        deps.logger.warn('[task-store] Corrupt tasks file, starting fresh:', err);
        tasks = [];
        return { ...EMPTY_SCHEDULE };
      }
    },

    async save(file: TaskScheduleFile): Promise<void> {
      await deps.fs.mkdir(deps.dataDir, { recursive: true });
      const data = JSON.stringify(file, null, 2);
      await deps.fs.writeFile(tmpPath, data);
      await deps.fs.rename(tmpPath, filePath);
      tasks = file.tasks;
    },

    getTask(id: string): ScheduledTask | undefined {
      return tasks.find((t) => t.id === id);
    },

    updateTask(id: string, updates: Partial<ScheduledTask>): void {
      const idx = tasks.findIndex((t) => t.id === id);
      if (idx >= 0) {
        tasks[idx] = { ...tasks[idx], ...updates };
      }
    },

    getTasks(): ScheduledTask[] {
      return tasks;
    },
  };
}
