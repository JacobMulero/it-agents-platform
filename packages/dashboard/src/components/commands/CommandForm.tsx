import { useState } from 'react';
import type { AgentInfo } from '@it-agents/shared';
import { AgentSelector } from './AgentSelector.js';

export interface CommandSubmitData {
  agentIds: string[];
  command: string;
  timeout: number;
}

interface CommandFormProps {
  agents: AgentInfo[];
  selectedAgents: string[];
  onSelectedAgentsChange: (ids: string[]) => void;
  onSubmit: (data: CommandSubmitData) => void;
  disabled?: boolean;
}

export function CommandForm({ agents, selectedAgents, onSelectedAgentsChange, onSubmit, disabled }: CommandFormProps) {
  const [command, setCommand] = useState('');
  const [timeout, setTimeout_] = useState(60);

  const canSubmit = selectedAgents.length > 0 && command.trim().length > 0 && !disabled;

  function handleSubmit() {
    if (!canSubmit) return;
    onSubmit({ agentIds: selectedAgents, command: command.trim(), timeout });
  }

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <h3 className="text-slate-200 font-semibold mb-3">Send Command</h3>
      <AgentSelector agents={agents} selected={selectedAgents} onChange={onSelectedAgentsChange} />
      <textarea
        placeholder="Enter a command..."
        value={command}
        onChange={(e) => setCommand(e.target.value)}
        className="w-full min-h-[80px] mt-3 font-mono text-sm"
      />
      <p className="text-xs text-slate-500 mt-1">
        Nota: No se permiten pipes (|), redirecciones (&gt;, &lt;) ni chaining (&amp;&amp;, ||, ;)
      </p>
      <div className="flex items-center gap-3 mt-3">
        <label className="text-sm text-slate-400 flex items-center gap-2">
          Timeout (s):
          <input type="number" value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} min={5} max={3600} className="w-20" />
        </label>
        <button onClick={handleSubmit} disabled={!canSubmit} className="bg-blue-600 hover:bg-blue-700 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-6 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed">
          Execute
        </button>
      </div>
    </div>
  );
}
