import { useState } from 'react';
import type { TaskSchedule, TaskMode, TaskModel } from '@it-agents/shared';

export interface TaskFormData {
  name: string;
  agent_id: string;
  prompt: string;
  schedule: TaskSchedule;
  timeout_seconds: number;
  mode: TaskMode;
  model: TaskModel;
}

interface ScheduledTaskFormProps {
  agents: { id: string; name: string }[];
  onSubmit: (data: TaskFormData) => void;
  onCancel: () => void;
  initial?: Partial<TaskFormData>;
}

function describeCron(value: string): string {
  if (!value.trim()) return '';
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 5) return 'Invalid cron (need 5 fields)';
  return `Cron: ${value}`;
}

export function ScheduledTaskForm({ agents, onSubmit, onCancel, initial }: ScheduledTaskFormProps) {
  const [name, setName] = useState(initial?.name ?? '');
  const [agentId, setAgentId] = useState(initial?.agent_id ?? '');
  const [prompt, setPrompt] = useState(initial?.prompt ?? '');
  const [scheduleType, setScheduleType] = useState<TaskSchedule['type']>(initial?.schedule?.type ?? 'cron');
  const [scheduleValue, setScheduleValue] = useState(initial?.schedule?.value ?? '');
  const [timeout, setTimeout_] = useState(initial?.timeout_seconds ?? 300);
  const [mode, setMode] = useState<TaskMode>(initial?.mode ?? 'analysis');
  const [model, setModel] = useState<TaskModel>(initial?.model ?? 'standard');

  const isCronInvalid = scheduleType === 'cron' && scheduleValue.trim() !== '' && describeCron(scheduleValue).startsWith('Invalid');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onSubmit({
      name,
      agent_id: agentId,
      prompt,
      schedule: { type: scheduleType, value: scheduleValue } as TaskSchedule,
      timeout_seconds: timeout,
      mode,
      model,
    });
  }

  return (
    <form onSubmit={handleSubmit}>
      <div className="space-y-4">
        <div>
          <label htmlFor="task-name" className="block text-sm text-slate-300 mb-1">Name</label>
          <input id="task-name" value={name} onChange={(e) => setName(e.target.value)} required className="block w-full" />
        </div>

        <div>
          <label htmlFor="task-agent" className="block text-sm text-slate-300 mb-1">Agent</label>
          <select id="task-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} required className="block w-full">
            <option value="">Select agent...</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="task-prompt" className="block text-sm text-slate-300 mb-1">Prompt</label>
          <textarea id="task-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required rows={4} className="block w-full" />
        </div>

        <div>
          <label htmlFor="task-schedule-type" className="block text-sm text-slate-300 mb-1">Schedule type</label>
          <select id="task-schedule-type" value={scheduleType} onChange={(e) => setScheduleType(e.target.value as TaskSchedule['type'])} className="block w-full">
            <option value="cron">Cron</option>
            <option value="every">Every (interval)</option>
            <option value="at">At (datetime)</option>
          </select>
        </div>

        <div>
          <label htmlFor="task-schedule-value" className="block text-sm text-slate-300 mb-1">Schedule value</label>
          <input id="task-schedule-value" value={scheduleValue} onChange={(e) => setScheduleValue(e.target.value)} required className="block w-full font-mono" />
          {scheduleType === 'cron' && scheduleValue && (
            <div data-testid="cron-preview" className="mt-1 text-sm text-slate-500">
              {describeCron(scheduleValue)}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="task-timeout" className="block text-sm text-slate-300 mb-1">Timeout (seconds)</label>
          <input id="task-timeout" type="number" value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} min={10} max={3600} className="block w-32" />
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="task-mode" className="block text-sm text-slate-300 mb-1">Mode</label>
            <select id="task-mode" value={mode} onChange={(e) => setMode(e.target.value as TaskMode)} className="block w-full">
              <option value="analysis">Analysis</option>
              <option value="action">Action</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
          <div className="flex-1">
            <label htmlFor="task-model" className="block text-sm text-slate-300 mb-1">Model</label>
            <select id="task-model" value={model} onChange={(e) => setModel(e.target.value as TaskModel)} className="block w-full">
              <option value="fast">Fast</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </select>
          </div>
        </div>

        <div className="flex gap-3 justify-end pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="bg-slate-700 hover:bg-slate-600 text-slate-200 rounded-md px-4 py-2 text-sm transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isCronInvalid}
            className="bg-blue-600 hover:bg-blue-700 text-white rounded-md px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Save
          </button>
        </div>
      </div>
    </form>
  );
}
