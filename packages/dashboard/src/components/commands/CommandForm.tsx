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
}

export function CommandForm({ agents, selectedAgents, onSelectedAgentsChange, onSubmit }: CommandFormProps) {
  const [command, setCommand] = useState('');
  const [timeout, setTimeout_] = useState(60);

  const canSubmit = selectedAgents.length > 0 && command.trim().length > 0;

  function handleSubmit() {
    if (!canSubmit) return;
    onSubmit({ agentIds: selectedAgents, command: command.trim(), timeout });
  }

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 16 }}>
      <h3 style={{ margin: '0 0 12px' }}>Send Command</h3>
      <AgentSelector agents={agents} selected={selectedAgents} onChange={onSelectedAgentsChange} />
      <textarea
        placeholder="Enter a command..."
        value={command}
        onChange={(e) => setCommand(e.target.value)}
        style={{ width: '100%', minHeight: 80, marginTop: 12, padding: 8, fontFamily: 'monospace', border: '1px solid #d1d5db', borderRadius: 4 }}
      />
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 }}>
        <label>
          Timeout (s):
          <input type="number" value={timeout} onChange={(e) => setTimeout_(Number(e.target.value))} min={5} max={3600} style={{ width: 80, marginLeft: 8, padding: 4 }} />
        </label>
        <button onClick={handleSubmit} disabled={!canSubmit} style={{ padding: '8px 24px', cursor: canSubmit ? 'pointer' : 'not-allowed' }}>
          Execute
        </button>
      </div>
    </div>
  );
}
