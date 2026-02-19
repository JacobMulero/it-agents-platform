interface TerminalViewerProps {
  content: string;
}

export function TerminalViewer({ content }: TerminalViewerProps) {
  if (!content) {
    return (
      <div style={{ backgroundColor: '#111827', color: '#9ca3af', padding: 16, borderRadius: 4, fontFamily: 'monospace' }}>
        Waiting for output...
      </div>
    );
  }

  return (
    <pre
      role="log"
      aria-live="polite"
      style={{
        backgroundColor: 'rgb(17, 24, 39)',
        color: '#e5e7eb',
        padding: 16,
        borderRadius: 4,
        fontFamily: 'monospace',
        fontSize: 13,
        overflowY: 'auto',
        maxHeight: 400,
        margin: 0,
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
      }}
    >
      {content}
    </pre>
  );
}
