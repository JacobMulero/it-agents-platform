import { useState, useEffect, useCallback } from 'react';
import type { ScheduledTask, AgentInfo } from '@it-agents/shared';
import type { TaskWithAgent } from '../pages/ScheduledTasks/ScheduledTasksList.js';

interface UseScheduledTasksResult {
  tasks: TaskWithAgent[];
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useScheduledTasks(): UseScheduledTasksResult {
  const [tasks, setTasks] = useState<TaskWithAgent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const agentsRes = await fetch('/api/agents');
      if (!agentsRes.ok) throw new Error(`HTTP ${agentsRes.status}`);
      const agents = (await agentsRes.json()) as AgentInfo[];

      const allTasks: TaskWithAgent[] = [];
      for (const agent of agents) {
        const tasksRes = await fetch(`/api/agents/${agent.id}/tasks`);
        if (!tasksRes.ok) continue;
        const agentTasks = (await tasksRes.json()) as ScheduledTask[];
        for (const task of agentTasks) {
          allTasks.push({ ...task, agent_id: agent.id, agent_name: agent.name });
        }
      }
      setTasks(allTasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unknown error');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTasks();
  }, [fetchTasks]);

  return { tasks, loading, error, refetch: fetchTasks };
}
