export interface RecentCommand {
  id: string;
  command: string;
  status: string;
  created_at: string;
  duration_ms: number;
}

interface RecentCommandsListProps {
  commands: RecentCommand[];
}

export function RecentCommandsList({ commands }: RecentCommandsListProps) {
  if (commands.length === 0) {
    return <p style={{ color: '#9ca3af' }}>No commands sent to this agent</p>;
  }

  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {commands.map((cmd) => (
        <li key={cmd.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid #f3f4f6' }}>
          <span>{cmd.command}</span>
          <span style={{ color: cmd.status === 'success' ? '#22c55e' : '#ef4444' }}>{cmd.status}</span>
        </li>
      ))}
    </ul>
  );
}
