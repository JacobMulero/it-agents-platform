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
}

const STATUS_COLORS: Record<string, string> = {
  success: '#22c55e',
  failure: '#ef4444',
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

export function ScheduledTasksList({ tasks, onCreateClick }: ScheduledTasksListProps) {
  const [filter, setFilter] = useState<StatusFilter>('all');

  if (tasks.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: 48, color: '#6b7280' }}>
        <p>No scheduled tasks yet</p>
        <button onClick={onCreateClick} style={{ marginTop: 12, padding: '8px 16px', cursor: 'pointer' }}>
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
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        {filters.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            aria-pressed={filter === f.key}
            style={{
              padding: '4px 12px',
              cursor: 'pointer',
              fontWeight: filter === f.key ? 'bold' : 'normal',
            }}
          >
            {f.label}
          </button>
        ))}
      </div>
      <table role="grid" style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ textAlign: 'left', padding: 8 }}>Name</th>
            <th style={{ textAlign: 'left', padding: 8 }}>Agent</th>
            <th style={{ textAlign: 'left', padding: 8 }}>Schedule</th>
            <th style={{ textAlign: 'left', padding: 8 }}>Last Result</th>
            <th style={{ textAlign: 'left', padding: 8 }}>Status</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((task) => (
            <tr key={task.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
              <td style={{ padding: 8 }}>{task.name}</td>
              <td style={{ padding: 8 }}>{task.agent_name}</td>
              <td style={{ padding: 8, fontFamily: 'monospace', fontSize: 13 }}>{formatSchedule(task.schedule)}</td>
              <td style={{ padding: 8 }}>
                {task.last_status ? (
                  <span style={{ color: STATUS_COLORS[task.last_status] ?? '#6b7280' }}>{task.last_status}</span>
                ) : (
                  <span style={{ color: '#9ca3af' }}>—</span>
                )}
              </td>
              <td style={{ padding: 8 }}>{task.enabled ? 'Active' : 'Paused'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
