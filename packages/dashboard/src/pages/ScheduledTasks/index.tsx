import { useState, useCallback } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { useScheduledTasks } from '../../hooks/useScheduledTasks.js';
import { useApiClient } from '../../hooks/useApiClient.js';
import { ScheduledTasksList, type TaskWithAgent } from './ScheduledTasksList.js';
import { ScheduledTaskForm, type TaskFormData } from './ScheduledTaskForm.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

type ViewMode = 'list' | 'create' | 'edit';

export function ScheduledTasksPage() {
  const api = useApiClient();
  const { tasks, loading, error, refetch } = useScheduledTasks();
  const [view, setView] = useState<ViewMode>('list');
  const [editingTask, setEditingTask] = useState<TaskWithAgent | null>(null);
  const [agents, setAgents] = useState<{ id: string; name: string }[]>([]);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const loadAgents = useCallback(async () => {
    try {
      const response = await api.get<{ data: AgentInfo[] }>('/agents');
      setAgents(response.data.map((a) => ({ id: a.id, name: a.name })));
    } catch {
      setAgents([]);
    }
  }, [api]);

  function handleCreateClick() {
    setSubmitError(null);
    setEditingTask(null);
    void loadAgents();
    setView('create');
  }

  function handleEditClick(task: TaskWithAgent) {
    setSubmitError(null);
    setEditingTask(task);
    void loadAgents();
    setView('edit');
  }

  function handleCancel() {
    setView('list');
    setEditingTask(null);
    setSubmitError(null);
  }

  async function handleCreate(data: TaskFormData) {
    setSubmitError(null);
    try {
      await api.post(`/agents/${data.agent_id}/tasks`, {
        name: data.name,
        prompt: data.prompt,
        schedule_type: data.schedule.type,
        schedule_value: data.schedule.value,
        timeout_seconds: data.timeout_seconds,
        mode: data.mode,
        model: data.model,
      });
      setView('list');
      refetch();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Error al crear tarea');
    }
  }

  async function handleEdit(data: TaskFormData) {
    if (!editingTask) return;
    setSubmitError(null);
    try {
      await api.put(`/agents/${editingTask.agent_id}/tasks/${editingTask.id}`, {
        name: data.name,
        prompt: data.prompt,
        schedule_type: data.schedule.type,
        schedule_value: data.schedule.value,
        timeout_seconds: data.timeout_seconds,
        mode: data.mode,
        model: data.model,
      });
      setView('list');
      setEditingTask(null);
      refetch();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Error al actualizar tarea');
    }
  }

  if (view === 'create' || view === 'edit') {
    return (
      <div>
        <h1 className="text-2xl font-bold text-slate-100 mb-6">
          {view === 'create' ? 'Nueva tarea programada' : 'Editar tarea programada'}
        </h1>
        {submitError && (
          <div role="alert" className="text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-4 mb-4">
            {submitError}
          </div>
        )}
        <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-6">
          <ScheduledTaskForm
            agents={agents}
            onSubmit={view === 'create' ? handleCreate : handleEdit}
            onCancel={handleCancel}
            initial={editingTask ? {
              name: editingTask.name,
              agent_id: editingTask.agent_id,
              prompt: editingTask.prompt,
              schedule: editingTask.schedule,
              timeout_seconds: editingTask.timeout_seconds,
              mode: editingTask.mode,
              model: editingTask.model,
            } : undefined}
          />
        </div>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-slate-100">Tareas programadas</h1>
        <button
          onClick={handleCreateClick}
          className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Nueva tarea
        </button>
      </div>
      {loading && <LoadingSpinner />}
      {error && (
        <div role="alert" className="text-red-400 bg-red-500/10 border border-red-500/20 rounded-lg p-4">
          Error: {error}
        </div>
      )}
      {!loading && !error && (
        <ScheduledTasksList
          tasks={tasks}
          onCreateClick={handleCreateClick}
          onEditClick={handleEditClick}
        />
      )}
    </div>
  );
}
