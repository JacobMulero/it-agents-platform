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
    return <p style={{ color: '#9ca3af' }}>No commands sent yet.</p>;
  }

  return (
    <table style={{ width: '100%', borderCollapse: 'collapse' }}>
      <thead>
        <tr>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #e5e7eb' }}>Command</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #e5e7eb' }}>Agent</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #e5e7eb' }}>Status</th>
          <th style={{ textAlign: 'left', padding: 8, borderBottom: '1px solid #e5e7eb' }}>Duration</th>
        </tr>
      </thead>
      <tbody>
        {commands.map((cmd) => (
          <tr key={cmd.id} style={{ cursor: 'pointer' }}>
            <td colSpan={4} style={{ padding: 0 }}>
              <div onClick={() => setExpanded(expanded === cmd.id ? null : cmd.id)}
                style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', padding: 8, borderBottom: '1px solid #f3f4f6' }}>
                <span>{cmd.command}</span>
                <span>{cmd.agentName}</span>
                <span style={{ color: cmd.status === 'success' ? '#22c55e' : '#ef4444' }}>{cmd.status}</span>
                <span>{cmd.duration_ms}ms</span>
              </div>
              {expanded === cmd.id && (
                <div style={{ padding: '0 8px 8px' }}>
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
