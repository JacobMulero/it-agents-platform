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
    <ul role="feed" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
      {items.map((item) => (
        <li key={item.id} role="article" style={{ display: 'flex', gap: 12, padding: '8px 0', borderBottom: '1px solid #f3f4f6' }}>
          <span style={{ width: 20, textAlign: 'center' }}>{TYPE_ICONS[item.type] ?? '·'}</span>
          <time dateTime={item.timestamp} style={{ color: '#6b7280', fontSize: 13, whiteSpace: 'nowrap' }}>
            {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </time>
          <span>{item.description}</span>
        </li>
      ))}
    </ul>
  );
}
