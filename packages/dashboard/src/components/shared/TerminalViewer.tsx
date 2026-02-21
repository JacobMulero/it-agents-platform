interface TerminalViewerProps {
  content: string;
  status?: 'running' | 'success' | 'failure' | 'timeout';
}

export function TerminalViewer({ content, status }: TerminalViewerProps) {
  if (!content) {
    if (status && status !== 'running') {
      return (
        <div className="bg-slate-950 text-emerald-500 p-4 rounded-lg font-mono text-sm">
          Comando ejecutado correctamente (sin output)
        </div>
      );
    }
    return (
      <div className="bg-slate-950 text-slate-500 p-4 rounded-lg font-mono text-sm">
        Waiting for output...
      </div>
    );
  }

  return (
    <pre
      role="log"
      aria-live="polite"
      className="bg-slate-950 text-emerald-400 p-4 rounded-lg font-mono text-sm overflow-y-auto max-h-[400px] m-0 whitespace-pre-wrap break-words"
    >
      {content}
    </pre>
  );
}
