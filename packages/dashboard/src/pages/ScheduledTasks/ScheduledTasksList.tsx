import { useState } from 'react';
import type { ScheduledTask } from '@it-agents/shared';

export interface TaskWithAgent extends ScheduledTask {
  agent_id: string;
  agent_name: string;
}

type StatusFilter = 'all' | 'active' | 'paused' | 'error';

interface ScheduledTasksListProps {
  tasks: TaskWithAgent[];
  onCreateClick: () => void;
  onEditClick?: (task: TaskWithAgent) => void;
}

const STATUS_CLASSES: Record<string, string> = {
  success: 'text-emerald-400',
  failure: 'text-red-400',
};

function formatSchedule(schedule: ScheduledTask['schedule']): string {
  switch (schedule.type) {
    case 'cron':
      return `cron: ${schedule.value}`;
    case 'every':
      return `every ${schedule.value}`;
    case 'at':
      return `at ${schedule.value}`;
  }
}

function matchesFilter(task: TaskWithAgent, filter: StatusFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'active':
      return task.enabled;
    case 'paused':
      return !task.enabled;
    case 'error':
      return task.last_status === 'failure';
  }
}

export function ScheduledTasksList({ tasks, onCreateClick, onEditClick }: ScheduledTasksListProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  if (tasks.length === 0) {
    return (
      <div className="text-center py-12 text-slate-500">
        <p>No scheduled tasks yet</p>
        <button
          onClick={onCreateClick}
          className="mt-3 bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors"
        >
          Crear tarea
        </button>
      </div>
    );
  }

  const filters: { key: StatusFilter; label: string }[] = [
    { key: 'all', label: 'Todas' },
    { key: 'active', label: 'Activa' },
    { key: 'paused', label: 'Pausada' },
    { key: 'error', label: 'Error' },
  ];

  const filtered = tasks.filter((t) => matchesFilter(t, filter));

  return (
    <div>
      <div className="flex gap-1 mb-4">
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
              filter === f.key
                ? 'bg-slate-800 text-slate-100 font-medium'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <table role="grid" className="responsive-table">
        <thead>
          <tr>
            <th>Name</th>
            <th>Agent</th>
            <th>Schedule</th>
            <th>Last Result</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((task) => (
            <tr key={task.id}>
              <td data-label="Name">{task.name}</td>
              <td data-label="Agent">{task.agent_name}</td>
              <td data-label="Schedule" className="font-mono text-sm">{formatSchedule(task.schedule)}</td>
              <td data-label="Last Result">
                {task.last_status ? (
                  <span className={STATUS_CLASSES[task.last_status] ?? 'text-slate-400'}>{task.last_status}</span>
                ) : (
                  <span className="text-slate-500">&mdash;</span>
                )}
              </td>
              <td data-label="Status">{task.enabled ? 'Active' : 'Paused'}</td>
              <td data-label="">
                {onEditClick && (
                  <button
                    onClick={() => onEditClick(task)}
                    className="text-xs text-slate-400 hover:text-slate-200 transition-colors px-2 py-1 rounded hover:bg-slate-700"
                  >
                    Editar
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
