import { useState } from 'react';
import type { AgentInfo, CommandType } from '@it-agents/shared';
import { AgentSelector } from './AgentSelector.js';
import { TemplateSelector, type TemplateItem } from './TemplateSelector.js';

export interface CommandSubmitData {
  agentIds: string[];
  command: string;
  timeout: number;
  type: CommandType;
  templateId?: string;
  templateParams?: Record<string, string>;
}

interface CommandFormProps {
  agents: AgentInfo[];
  selectedAgents: string[];
  onSelectedAgentsChange: (ids: string[]) => void;
  onSubmit: (data: CommandSubmitData) => void;
  disabled?: boolean;
  agentStatuses?: Map<string, string>;
}

type TabMode = 'free' | 'template';

export function CommandForm({
  agents,
  selectedAgents,
  onSelectedAgentsChange,
  onSubmit,
  disabled,
  agentStatuses,
}: CommandFormProps) {
  const [mode, setMode] = useState<TabMode>('free');
  const [executionType, setExecutionType] = useState<CommandType>('command');
  const [command, setCommand] = useState('');
  const [timeout, setTimeout_] = useState(60);

  const isPrompt = executionType === 'prompt';

  const canSubmitFree =
    selectedAgents.length > 0 && command.trim().length > 0 && !disabled;

  function handleExecutionTypeChange(type: CommandType) {
    setExecutionType(type);
    setTimeout_(type === 'prompt' ? 120 : 60);
  }

  function handleSubmitFree() {
    if (!canSubmitFree) return;
    onSubmit({ agentIds: selectedAgents, command: command.trim(), timeout, type: executionType });
  }

  function handleTemplateSelect(template: TemplateItem, params: Record<string, string>) {
    if (selectedAgents.length === 0 || disabled) return;
    onSubmit({
      agentIds: selectedAgents,
      command: template.prompt,
      timeout: template.timeout_seconds,
      type: 'command',
      templateId: template.id,
      templateParams: params,
    });
  }

  // A5: Determine if the single selected agent is offline
  const isAgentOffline =
    selectedAgents.length === 1 &&
    agentStatuses !== undefined &&
    agentStatuses.get(selectedAgents[0]) !== undefined &&
    agentStatuses.get(selectedAgents[0]) !== 'online';

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <h3 className="text-slate-200 font-semibold mb-3">Send Command</h3>

      <AgentSelector
        agents={agents}
        selected={selectedAgents}
        onChange={onSelectedAgentsChange}
      />

      {/* A5: Offline warning */}
      {isAgentOffline && (
        <div className="mt-3 flex items-center gap-2 rounded-md bg-yellow-900/40 border border-yellow-700 px-3 py-2 text-yellow-300 text-sm">
          <span>&#9888;</span>
          Agente offline - el comando se encolara
        </div>
      )}

      {/* Tab switcher */}
      <div className="flex gap-1 mt-3 border-b border-slate-700 pb-0">
        <button
          onClick={() => setMode('free')}
          className={`px-4 py-1.5 text-sm font-medium rounded-t-md transition-colors ${
            mode === 'free'
              ? 'bg-slate-700 text-slate-100 border border-b-0 border-slate-600'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Comando libre
        </button>
        <button
          onClick={() => setMode('template')}
          className={`px-4 py-1.5 text-sm font-medium rounded-t-md transition-colors ${
            mode === 'template'
              ? 'bg-slate-700 text-slate-100 border border-b-0 border-slate-600'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          Template
        </button>
      </div>

      {/* Tab content */}
      <div className="pt-3">
        {mode === 'free' ? (
          <>
            {/* Execution type toggle */}
            <div className="flex gap-1 mb-3">
              <button
                onClick={() => handleExecutionTypeChange('command')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  !isPrompt
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Comando
              </button>
              <button
                onClick={() => handleExecutionTypeChange('prompt')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors ${
                  isPrompt
                    ? 'bg-purple-600 text-white'
                    : 'bg-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                Prompt IA
              </button>
            </div>

            <textarea
              placeholder={isPrompt ? 'Escribe un prompt en lenguaje natural...' : 'Enter a command...'}
              value={command}
              onChange={(e) => setCommand(e.target.value)}
              className="w-full min-h-[80px] font-mono text-sm"
            />
            {!isPrompt && (
              <p className="text-xs text-slate-500 mt-1">
                Nota: No se permiten pipes (|), redirecciones (&gt;, &lt;) ni chaining
                (&amp;&amp;, ||, ;)
              </p>
            )}
            <div className="flex items-center gap-3 mt-3">
              <label className="text-sm text-slate-400 flex items-center gap-2">
                Timeout (s):
                <input
                  type="number"
                  value={timeout}
                  onChange={(e) => setTimeout_(Number(e.target.value))}
                  min={5}
                  max={3600}
                  className="w-20"
                />
              </label>
              <button
                onClick={handleSubmitFree}
                disabled={!canSubmitFree}
                className={`${
                  isPrompt
                    ? 'bg-purple-600 hover:bg-purple-700'
                    : 'bg-blue-600 hover:bg-blue-700'
                } disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-md px-6 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed`}
              >
                Execute
              </button>
            </div>
          </>
        ) : (
          <TemplateSelector onSelect={handleTemplateSelect} />
        )}
      </div>
    </div>
  );
}
