import { useState } from 'react';
import type { ScheduledTask } from '@it-agents/shared';

interface TaskExecution {
  id: string;
  started_at: string;
  finished_at: string;
  status: 'success' | 'failure';
  duration_ms: number;
}

interface ScheduledTaskDetailProps {
  task: ScheduledTask & { agent_id: string; agent_name: string };
  executions: TaskExecution[];
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
  onBack: () => void;
}

const STATUS_COLORS: Record<string, string> = {
  success: '#22c55e',
  failure: '#ef4444',
};

function formatDuration(ms: number): string {
  const secs = Math.round(ms / 1000);
  if (secs < 60) return `${secs}s`;
  const mins = Math.floor(secs / 60);
  const rem = secs % 60;
  return `${mins}m ${rem}s`;
}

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

export function ScheduledTaskDetail({ task, executions, onPause, onResume, onDelete, onBack }: ScheduledTaskDetailProps) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <div>
      <button onClick={onBack} style={{ marginBottom: 16 }}>&larr; Back</button>

      <h2>{task.name}</h2>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 24 }}>
        <div>
          <strong>Agent:</strong> {task.agent_name}
        </div>
        <div>
          <strong>Schedule:</strong> {formatSchedule(task.schedule)}
        </div>
        <div>
          <strong>Mode:</strong> {task.mode}
        </div>
        <div>
          <strong>Model:</strong> {task.model}
        </div>
        <div>
          <strong>Timeout:</strong> {task.timeout_seconds}s
        </div>
        <div>
          <strong>Total runs:</strong> {task.total_runs}
        </div>
        <div>
          <strong>Status:</strong> {task.enabled ? 'Active' : 'Paused'}
        </div>
        <div>
          <strong>Last result:</strong>{' '}
          {task.last_status ? (
            <span style={{ color: STATUS_COLORS[task.last_status] }}>{task.last_status}</span>
          ) : (
            '—'
          )}
        </div>
      </div>

      <div style={{ marginBottom: 16 }}>
        <strong>Prompt:</strong>
        <pre style={{ background: '#f9fafb', padding: 12, borderRadius: 4, whiteSpace: 'pre-wrap' }}>{task.prompt}</pre>
      </div>

      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        {task.enabled ? (
          <button onClick={onPause}>Pause</button>
        ) : (
          <button onClick={onResume}>Resume</button>
        )}
        {!confirmDelete ? (
          <button onClick={() => setConfirmDelete(true)} style={{ color: '#ef4444' }}>Delete</button>
        ) : (
          <button onClick={onDelete} style={{ color: '#ef4444', fontWeight: 'bold' }}>Confirm delete</button>
        )}
      </div>

      <h3>Execution History</h3>
      {executions.length === 0 ? (
        <p style={{ color: '#9ca3af' }}>No executions yet</p>
      ) : (
        <table role="grid" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr>
              <th style={{ textAlign: 'left', padding: 8 }}>Date</th>
              <th style={{ textAlign: 'left', padding: 8 }}>Status</th>
              <th style={{ textAlign: 'left', padding: 8 }}>Duration</th>
            </tr>
          </thead>
          <tbody>
            {executions.map((exec) => (
              <tr key={exec.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                <td style={{ padding: 8 }}>{new Date(exec.started_at).toLocaleString()}</td>
                <td style={{ padding: 8 }}>
                  <span style={{ color: STATUS_COLORS[exec.status] }}>{exec.status}</span>
                </td>
                <td style={{ padding: 8 }}>{formatDuration(exec.duration_ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
