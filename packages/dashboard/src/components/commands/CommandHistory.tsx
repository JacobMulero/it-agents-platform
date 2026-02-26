import { useState } from 'react';
import { TerminalViewer } from '../shared/TerminalViewer.js';
import type { CommandType } from '@it-agents/shared';

export interface HistoryCommand {
  id: string;
  command: string;
  agentName: string;
  status: string;
  created_at: string;
  duration_ms: number;
  output: string;
  type?: CommandType;
}

interface CommandHistoryProps {
  commands: HistoryCommand[];
}

export function CommandHistory({ commands }: CommandHistoryProps) {
  const [expanded, setExpanded] = useState<string | null>(null);

  if (commands.length === 0) {
    return <p className="text-slate-500 text-sm">No commands sent yet.</p>;
  }

  return (
    <table className="responsive-table">
      <thead>
        <tr>
          <th>Type</th>
          <th>Command</th>
          <th>Agent</th>
          <th>Status</th>
          <th>Duration</th>
        </tr>
      </thead>
      <tbody>
        {commands.map((cmd) => {
          const isPrompt = cmd.type === 'prompt';
          return (
            <tr key={cmd.id} className="cursor-pointer">
              <td colSpan={5} data-label="Command" className="!p-0">
                <div onClick={() => setExpanded(expanded === cmd.id ? null : cmd.id)}
                  className="grid grid-cols-5 px-4 py-3">
                  <span>
                    {isPrompt ? (
                      <span className="inline-block px-1.5 py-0.5 text-xs font-medium rounded bg-purple-600/30 text-purple-300 border border-purple-500/30">Prompt</span>
                    ) : (
                      <span className="inline-block px-1.5 py-0.5 text-xs font-medium rounded bg-slate-600/30 text-slate-300 border border-slate-500/30">Shell</span>
                    )}
                  </span>
                  <span className="font-mono text-sm">{cmd.command}</span>
                  <span>{cmd.agentName}</span>
                  <span className={cmd.status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{cmd.status}</span>
                  <span className="text-slate-400">{cmd.duration_ms}ms</span>
                </div>
                {expanded === cmd.id && (
                  <div className="px-4 pb-3">
                    <TerminalViewer content={cmd.output} />
                  </div>
                )}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
