export interface ActivityItem {
  id: string;
  type: 'status_change' | 'alert' | 'approval' | 'command';
  description: string;
  timestamp: string;
}

interface ActivityFeedProps {
  items: ActivityItem[];
}

const TYPE_ICONS: Record<string, string> = {
  status_change: '●',
  alert: '⚠',
  approval: '✓',
  command: '▶',
};

export function ActivityFeed({ items }: ActivityFeedProps) {
  if (items.length === 0) return null;

  return (
    <ul role="feed" className="space-y-0 list-none p-0 m-0">
      {items.map((item) => (
        <li key={item.id} role="article" className="flex gap-3 py-2 border-b border-slate-700/50">
          <span className="w-5 text-center text-slate-500">{TYPE_ICONS[item.type] ?? '·'}</span>
          <time dateTime={item.timestamp} className="text-slate-500 text-sm whitespace-nowrap">
            {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
          <span className="text-slate-300">{item.description}</span>
        </li>
      ))}
    </ul>
  );
}
