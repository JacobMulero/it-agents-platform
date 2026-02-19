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
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div>
          <label htmlFor="task-name">Name</label>
          <input id="task-name" value={name} onChange={(e) => setName(e.target.value)} required style={{ display: 'block', width: '100%', padding: 8 }} />
        </div>

        <div>
          <label htmlFor="task-agent">Agent</label>
          <select id="task-agent" value={agentId} onChange={(e) => setAgentId(e.target.value)} required style={{ display: 'block', width: '100%', padding: 8 }}>
            <option value="">Select agent...</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="task-prompt">Prompt</label>
          <textarea id="task-prompt" value={prompt} onChange={(e) => setPrompt(e.target.value)} required rows={4} style={{ display: 'block', width: '100%', padding: 8 }} />
        </div>

        <div>
          <label htmlFor="task-schedule-type">Schedule type</label>
          <select id="task-schedule-type" value={scheduleType} onChange={(e) => setScheduleType(e.target.value as TaskSchedule['type'])} style={{ display: 'block', width: '100%', padding: 8 }}>
            <option value="cron">Cron</option>
            <option value="every">Every (interval)</option>
            <option value="at">At (datetime)</option>
          </select>
        </div>

        <div>
          <label htmlFor="task-schedule-value">Schedule value</label>
          <input id="task-schedule-value" value={scheduleValue} onChange={(e) => setScheduleValue(e.target.value)} required style={{ display: 'block', width: '100%', padding: 8, fontFamily: 'monospace' }} />
          {scheduleType === 'cron' && scheduleValue && (
            <div data-testid="cron-preview" style={{ marginTop: 4, fontSize: 13, color: '#6b7280' }}>
              {describeCron(scheduleValue)}
            </div>
          )}
        </div>

        <div>
          <label htmlFor="task-timeout">Timeout (seconds)</label>
          <input id="task-timeout" type="number" value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} min={10} max={3600} style={{ display: 'block', width: '100%', padding: 8 }} />
        </div>

        <div style={{ display: 'flex', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <label htmlFor="task-mode">Mode</label>
            <select id="task-mode" value={mode} onChange={(e) => setMode(e.target.value as TaskMode)} style={{ display: 'block', width: '100%', padding: 8 }}>
              <option value="analysis">Analysis</option>
              <option value="action">Action</option>
              <option value="maintenance">Maintenance</option>
            </select>
          </div>
          <div style={{ flex: 1 }}>
            <label htmlFor="task-model">Model</label>
            <select id="task-model" value={model} onChange={(e) => setModel(e.target.value as TaskModel)} style={{ display: 'block', width: '100%', padding: 8 }}>
              <option value="fast">Fast</option>
              <option value="standard">Standard</option>
              <option value="deep">Deep</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'flex-end' }}>
          <button type="button" onClick={onCancel}>Cancel</button>
          <button type="submit">Save</button>
        </div>
      </div>
    </form>
  );
}
