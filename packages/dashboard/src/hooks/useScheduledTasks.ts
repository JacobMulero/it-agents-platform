import { useState, useEffect, useCallback } from 'react';
import type { ScheduledTask, AgentInfo } from '@it-agents/shared';
import type { TaskWithAgent } from '../pages/ScheduledTasks/ScheduledTasksList.js';
import { useApiClient } from './useApiClient.js';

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
          const tasksResponse = await api.get<{ data: ScheduledTask[] }>(`/agents/${agent.id}/tasks`);
          for (const task of tasksResponse.data) {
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
