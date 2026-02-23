import { useState } from 'react';
import type { ScheduledTask } from '@it-agents/shared';

interface TaskExecution {
  id: string;
  started_at: string;
  finished_at: string;
  status: 'success' | 'failure';
  duration_ms: number;
  output?: string;
}

interface ScheduledTaskDetailProps {
  task: ScheduledTask & { agent_id: string; agent_name: string };
  executions: TaskExecution[];
  onPause: () => void;
  onResume: () => void;
  onDelete: () => void;
  onBack: () => void;
}

const STATUS_CLASSES: Record<string, string> = {
  success: 'text-emerald-400',
  failure: 'text-red-400',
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
  const [expandedOutputs, setExpandedOutputs] = useState<Set<string>>(new Set());

  function toggleOutput(id: string) {
    setExpandedOutputs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div>
      <button onClick={onBack} className="text-sm text-slate-400 hover:text-slate-200 mb-4 inline-block transition-colors">
        &larr; Back
      </button>

      <h2 className="text-xl font-bold text-slate-100 mb-4">{task.name}</h2>

      <div className="grid grid-cols-2 gap-4 mb-6 bg-slate-800 border border-slate-700 rounded-lg p-4">
        <div>
          <span className="text-slate-400 text-sm">Agent:</span>
          <span className="text-slate-200 ml-1">{task.agent_name}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Schedule:</span>
          <span className="text-slate-200 ml-1">{formatSchedule(task.schedule)}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Mode:</span>
          <span className="text-slate-200 ml-1">{task.mode}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Model:</span>
          <span className="text-slate-200 ml-1">{task.model}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Timeout:</span>
          <span className="text-slate-200 ml-1">{task.timeout_seconds}s</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Total runs:</span>
          <span className="text-slate-200 ml-1">{task.total_runs}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Status:</span>
          <span className="text-slate-200 ml-1">{task.enabled ? 'Active' : 'Paused'}</span>
        </div>
        <div>
          <span className="text-slate-400 text-sm">Last result:</span>
          <span className="ml-1">
            {task.last_status ? (
              <span className={STATUS_CLASSES[task.last_status]}>{task.last_status}</span>
            ) : (
              <span className="text-slate-200">&mdash;</span>
            )}
          </span>
        </div>
      </div>

      <div className="mb-6">
        <span className="text-slate-400 text-sm">Prompt:</span>
        <pre className="bg-slate-950 text-emerald-400 p-3 rounded-lg font-mono text-sm whitespace-pre-wrap mt-1">{task.prompt}</pre>
      </div>

      <div className="flex gap-3 mb-6">
        {task.enabled ? (
          <button
            onClick={onPause}
            className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Pause
          </button>
        ) : (
          <button
            onClick={onResume}
            className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-md px-4 py-2 text-sm transition-colors"
          >
            Resume
          </button>
        )}
        {!confirmDelete ? (
          <button
            onClick={() => setConfirmDelete(true)}
            className="text-red-400 hover:text-red-300 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Delete
          </button>
        ) : (
          <button
            onClick={onDelete}
            className="bg-red-600 hover:bg-red-700 text-white rounded-md px-4 py-2 text-sm font-bold transition-colors"
          >
            Confirm delete
          </button>
        )}
      </div>

      <h3 className="text-lg font-semibold text-slate-200 mb-3">Execution History</h3>
      {executions.length === 0 ? (
        <p className="text-slate-500 text-sm">No executions yet</p>
      ) : (
        <table role="grid" className="responsive-table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Status</th>
              <th>Duration</th>
              <th>Output</th>
            </tr>
          </thead>
          <tbody>
            {executions.map((exec) => (
              <>
                <tr key={exec.id}>
                  <td data-label="Date">{new Date(exec.started_at).toLocaleString()}</td>
                  <td data-label="Status">
                    <span className={STATUS_CLASSES[exec.status]}>{exec.status}</span>
                  </td>
                  <td data-label="Duration">{formatDuration(exec.duration_ms)}</td>
                  <td data-label="Output">
                    {exec.output ? (
                      <button
                        onClick={() => toggleOutput(exec.id)}
                        className="text-xs text-slate-400 hover:text-slate-200 transition-colors"
                      >
                        {expandedOutputs.has(exec.id) ? 'Hide' : 'Show'}
                      </button>
                    ) : (
                      <span className="text-slate-600">&mdash;</span>
                    )}
                  </td>
                </tr>
                {exec.output && expandedOutputs.has(exec.id) && (
                  <tr key={`${exec.id}-output`}>
                    <td colSpan={4} data-label="Output">
                      <pre className="bg-slate-950 text-emerald-400 font-mono text-xs p-3 rounded-lg whitespace-pre-wrap overflow-auto max-h-64">
                        {exec.output}
                      </pre>
                    </td>
                  </tr>
                )}
              </>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
