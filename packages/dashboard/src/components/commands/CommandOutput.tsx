import { TerminalViewer } from '../shared/TerminalViewer.js';

interface CommandOutputProps {
  command: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
}

const STATUS_COLORS: Record<string, string> = {
  running: '#3b82f6',
  success: '#22c55e',
  failure: '#ef4444',
  timeout: '#eab308',
};

export function CommandOutput({ command, agentName, status, output, exitCode, duration }: CommandOutputProps) {
  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, marginTop: 16 }}>
      <div style={{ padding: '8px 16px', borderBottom: '1px solid #e5e7eb', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span>
          <strong>{agentName}</strong> &mdash; <code>{command}</code>
        </span>
        <span style={{ color: STATUS_COLORS[status], fontWeight: 600 }}>
          {status === 'running' ? 'Executing...' : status}
        </span>
      </div>
      <TerminalViewer content={output} />
      {status !== 'running' && (
        <div style={{ padding: '4px 16px', fontSize: 12, color: '#6b7280' }}>
          {exitCode !== undefined && <span>Exit code: {exitCode}</span>}
          {duration !== undefined && <span style={{ marginLeft: 16 }}>Duration: {duration}ms</span>}
        </div>
      )}
    </div>
  );
}
