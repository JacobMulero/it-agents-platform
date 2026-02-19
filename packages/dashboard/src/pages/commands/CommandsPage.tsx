import { useState } from 'react';
import { useAgents } from '../../hooks/useAgents.js';
import { CommandForm, type CommandSubmitData } from '../../components/commands/CommandForm.js';
import { CommandOutput } from '../../components/commands/CommandOutput.js';
import { CommandHistory, type HistoryCommand } from '../../components/commands/CommandHistory.js';

interface ActiveCommand {
  id: string;
  command: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
}

export function CommandsPage() {
  const { agents } = useAgents();
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);
  const [activeCommands, setActiveCommands] = useState<ActiveCommand[]>([]);
  const [history] = useState<HistoryCommand[]>([]);

  function handleSubmit(data: CommandSubmitData) {
    const agentName = agents.find((a) => a.id === data.agentIds[0])?.name ?? 'Unknown';
    const newCmd: ActiveCommand = {
      id: crypto.randomUUID(),
      command: data.command,
      agentName,
      status: 'running',
      output: '',
    };
    setActiveCommands((prev) => [newCmd, ...prev]);
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Commands</h1>
      <CommandForm
        agents={agents}
        selectedAgents={selectedAgents}
        onSelectedAgentsChange={setSelectedAgents}
        onSubmit={handleSubmit}
      />
      {activeCommands.map((cmd) => (
        <CommandOutput
          key={cmd.id}
          command={cmd.command}
          agentName={cmd.agentName}
          status={cmd.status}
          output={cmd.output}
          exitCode={cmd.exitCode}
          duration={cmd.duration}
        />
      ))}
      <div className="mt-6">
        <h2 className="text-lg font-semibold text-slate-200 mb-3">History</h2>
        <CommandHistory commands={history} />
      </div>
    </div>
  );
}
