import { useState, useEffect, useMemo, useCallback } from 'react';
import type { WsEvent } from '@it-agents/shared';
import { useAgents } from '../../hooks/useAgents.js';
import { useCommands } from '../../hooks/useCommands.js';
import { useRealtimeEvent } from '../../realtime/useRealtimeEvent.js';
import { CommandForm, type CommandSubmitData } from '../../components/commands/CommandForm.js';
import { CommandOutput } from '../../components/commands/CommandOutput.js';
import { CommandHistory } from '../../components/commands/CommandHistory.js';

export function CommandsPage() {
  const { agents } = useAgents();
  const { activeCommands, history, historyLoading, submitting, submitError, submitCommand, submitBulk, loadHistory } = useCommands();
  const [selectedAgents, setSelectedAgents] = useState<string[]>([]);

  const agentNameMap = useMemo(
    () => new Map(agents.map((a) => [a.id, a.name])),
    [agents],
  );

  const agentStatuses = useMemo(
    () => new Map(agents.map((a) => [a.id, a.status as string])),
    [agents],
  );

  // Update active command status via WebSocket events (B4)
  const handleCommandCompleted = useCallback((event: WsEvent) => {
    if (event.type !== 'command_completed') return;
    // Trigger a history reload so the completed command appears
    if (selectedAgents.length === 1) {
      void loadHistory(selectedAgents[0], agentNameMap);
    }
  }, [selectedAgents, agentNameMap, loadHistory]);

  useRealtimeEvent('command_completed', handleCommandCompleted);

  // Load history when selected agent changes (single selection)
  useEffect(() => {
    if (selectedAgents.length === 1) {
      void loadHistory(selectedAgents[0], agentNameMap);
    }
  }, [selectedAgents, agentNameMap, loadHistory]);

  async function handleSubmit(data: CommandSubmitData) {
    if (data.agentIds.length === 1) {
      const agentName = agentNameMap.get(data.agentIds[0]) ?? 'Unknown';
      await submitCommand(data.agentIds[0], agentName, data.command, data.timeout, data.type);
    } else {
      const agentList = data.agentIds.map((id) => ({ id, name: agentNameMap.get(id) ?? 'Unknown' }));
      await submitBulk(agentList, data.command, data.timeout, data.type);
    }

    // Refresh history after submit
    if (selectedAgents.length === 1) {
      void loadHistory(selectedAgents[0], agentNameMap);
    }
  }

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Commands</h1>
      <CommandForm
        agents={agents}
        selectedAgents={selectedAgents}
        onSelectedAgentsChange={setSelectedAgents}
        onSubmit={handleSubmit}
        disabled={submitting}
        agentStatuses={agentStatuses}
      />
      {submitError && <p className="text-red-400 text-sm mt-2">{submitError}</p>}
      {activeCommands.map((cmd) => (
        <CommandOutput
          key={cmd.id}
          command={cmd.command}
          agentName={cmd.agentName}
          status={cmd.status}
          output={cmd.output}
          exitCode={cmd.exitCode}
          duration={cmd.duration}
          errorMessage={cmd.errorMessage}
          type={cmd.type}
        />
      ))}
      <div className="mt-6">
        <h2 className="text-lg font-semibold text-slate-200 mb-3">History</h2>
        {historyLoading ? (
          <p className="text-slate-500 text-sm">Loading history...</p>
        ) : (
          <CommandHistory commands={history} />
        )}
      </div>
    </div>
  );
}
