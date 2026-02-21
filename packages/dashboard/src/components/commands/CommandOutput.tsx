import { TerminalViewer } from '../shared/TerminalViewer.js';

interface CommandOutputProps {
  command: string;
  agentName: string;
  status: 'running' | 'success' | 'failure' | 'timeout';
  output: string;
  exitCode?: number;
  duration?: number;
  errorMessage?: string;
}

const STATUS_CLASSES: Record<string, string> = {
  running: 'text-blue-400',
  success: 'text-emerald-400',
  failure: 'text-red-400',
  timeout: 'text-amber-400',
};

export function CommandOutput({ command, agentName, status, output, exitCode, duration, errorMessage }: CommandOutputProps) {
  return (
    <div className="border border-slate-700 rounded-lg mt-4 overflow-hidden">
      <div className="px-4 py-2 border-b border-slate-700 flex justify-between items-center bg-slate-800">
        <span>
          <strong className="text-slate-300">{agentName}</strong> &mdash; <code className="text-sm text-slate-400">{command}</code>
        </span>
        <span className={`${STATUS_CLASSES[status]} font-semibold text-sm`}>
          {status === 'running' ? 'Executing...' : status}
        </span>
      </div>
      <TerminalViewer content={output} status={status} />
      {errorMessage && (
        <pre className="bg-slate-950 text-red-400 p-4 font-mono text-sm whitespace-pre-wrap border-t border-slate-800 m-0">
          {errorMessage}
        </pre>
      )}
      {status !== 'running' && (
        <div className="px-4 py-1.5 text-xs text-slate-500 border-t border-slate-700/50">
          {exitCode !== undefined && <span>Exit code: {exitCode}</span>}
          {duration !== undefined && <span className="ml-4">Duration: {duration}ms</span>}
        </div>
      )}
    </div>
  );
}
