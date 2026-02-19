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
    return <p className="text-slate-500 text-sm">No commands sent to this agent</p>;
  }

  return (
    <ul className="divide-y divide-slate-700/50">
      {commands.map((cmd) => (
        <li key={cmd.id} className="flex justify-between py-2">
          <span className="text-slate-300 font-mono text-sm">{cmd.command}</span>
          <span className={cmd.status === 'success' ? 'text-emerald-400' : 'text-red-400'}>{cmd.status}</span>
        </li>
      ))}
    </ul>
  );
}
