import { useState } from 'react';
import { TerminalViewer } from '../shared/TerminalViewer.js';

export interface HistoryCommand {
  id: string;
  command: string;
  agentName: string;
  status: string;
  created_at: string;
  duration_ms: number;
  output: string;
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
          <th>Command</th>
          <th>Agent</th>
          <th>Status</th>
          <th>Duration</th>
        </tr>
      </thead>
      <tbody>
        {commands.map((cmd) => (
          <tr key={cmd.id} className="cursor-pointer">
            <td colSpan={4} data-label="Command" className="!p-0">
              <div onClick={() => setExpanded(expanded === cmd.id ? null : cmd.id)}
                className="grid grid-cols-4 px-4 py-3">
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
        ))}
      </tbody>
    </table>
  );
}
