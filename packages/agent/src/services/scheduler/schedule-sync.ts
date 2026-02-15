import type { ScheduledTask } from '@it-agents/shared';
import type { TaskStore } from './task-store.js';

export interface SyncResponse {
  authoritative_tasks: ScheduledTask[];
  synced_at: string;
}

export interface ScheduleSyncDeps {
  sendSync: (localTasks: ScheduledTask[], syncedAt: string | null) => Promise<SyncResponse>;
  store: TaskStore;
  logger: { info: (...args: unknown[]) => void; warn: (...args: unknown[]) => void; error: (...args: unknown[]) => void };
}

export interface SyncResult {
  added: number;
  removed: number;
  updated: number;
}

export interface ScheduleSync {
  sync(): Promise<SyncResult>;
}

/** Fields preserved from local during merge (cloud doesn't track these) */
const LOCAL_STATS_FIELDS: (keyof ScheduledTask)[] = [
  'last_run_at', 'last_status', 'next_run_at', 'total_runs', 'consecutive_failures',
];

export function createScheduleSync(deps: ScheduleSyncDeps): ScheduleSync {
  return {
    async sync(): Promise<SyncResult> {
      const localTasks = deps.store.getTasks();
      const localMap = new Map(localTasks.map((t) => [t.id, t]));

      const response = await deps.sendSync(localTasks, null);
      const cloudTasks = response.authoritative_tasks;
      const cloudIds = new Set(cloudTasks.map((t) => t.id));

      let added = 0;
      let removed = 0;
      let updated = 0;

      const mergedTasks: ScheduledTask[] = [];

      for (const cloudTask of cloudTasks) {
        const local = localMap.get(cloudTask.id);

        if (!local) {
          // New task from cloud
          mergedTasks.push(cloudTask);
          added++;
        } else {
          // Existing task - cloud wins for config, local wins for stats
          const merged = { ...cloudTask };
          for (const field of LOCAL_STATS_FIELDS) {
            (merged as Record<string, unknown>)[field] = local[field];
          }

          // Detect prompt version change
          if (local.prompt_version < cloudTask.prompt_version) {
            deps.logger.info(
              `[schedule-sync] Tarea ${cloudTask.name}: prompt actualizado v${local.prompt_version} -> v${cloudTask.prompt_version}`,
            );
          }

          mergedTasks.push(merged);
          updated++;
        }
      }

      // Count removed (local tasks not in cloud)
      for (const localTask of localTasks) {
        if (!cloudIds.has(localTask.id)) {
          removed++;
        }
      }

      await deps.store.save({
        version: 2,
        synced_at: response.synced_at,
        tasks: mergedTasks,
      });

      deps.logger.info(
        `[schedule-sync] Sync complete: ${added} added, ${updated} updated, ${removed} removed`,
      );

      return { added, removed, updated };
    },
  };
}
