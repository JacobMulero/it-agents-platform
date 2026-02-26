import { useState, useEffect, useCallback } from 'react';
import type { ScheduledTask, AgentInfo, TaskSchedule } from '@it-agents/shared';
import type { TaskWithAgent } from '../pages/ScheduledTasks/ScheduledTasksList.js';
import { useApiClient } from './useApiClient.js';

interface ApiTaskRow {
  id: string;
  name: string;
  prompt: string;
  prompt_version: number;
  schedule_type: TaskSchedule['type'];
  schedule_value: string;
  timeout_seconds: number;
  mode: ScheduledTask['mode'];
  model: ScheduledTask['model'];
  max_retries: number;
  backoff_base_seconds: number;
  backoff_cap_seconds: number;
  enabled: boolean;
  last_run_at: string | null;
  last_status: 'success' | 'failure' | null;
  next_run_at: string | null;
  total_runs: number;
  consecutive_failures: number;
}

function mapApiTaskToScheduledTask(row: ApiTaskRow): ScheduledTask {
  return {
    id: row.id,
    name: row.name,
    prompt: row.prompt,
    prompt_version: row.prompt_version,
    schedule: { type: row.schedule_type, value: row.schedule_value } as TaskSchedule,
    timeout_seconds: row.timeout_seconds,
    mode: row.mode,
    model: row.model,
    retry_policy: {
      max_retries: row.max_retries,
      backoff_base: row.backoff_base_seconds,
      backoff_cap: row.backoff_cap_seconds,
    },
    enabled: row.enabled,
    last_run_at: row.last_run_at,
    last_status: row.last_status,
    next_run_at: row.next_run_at ?? null,
    total_runs: row.total_runs ?? 0,
    consecutive_failures: row.consecutive_failures ?? 0,
  };
}

interface UseScheduledTasksResult {
  tasks: TaskWithAgent[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useScheduledTasks(): UseScheduledTasksResult {
  const api = useApiClient();
  const [tasks, setTasks] = useState<TaskWithAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const agentsResponse = await api.get<{ data: AgentInfo[] }>('/agents');

      const allTasks: TaskWithAgent[] = [];
      for (const agent of agentsResponse.data) {
        try {
          const tasksResponse = await api.get<{ data: ApiTaskRow[] }>(`/agents/${agent.id}/tasks`);
          for (const row of tasksResponse.data) {
            const task = mapApiTaskToScheduledTask(row);
            allTasks.push({ ...task, agent_id: agent.id, agent_name: agent.name });
          }
        } catch {
          continue;
        }
      }
      setTasks(allTasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  return { tasks, loading, error, refetch: fetchTasks };
}
