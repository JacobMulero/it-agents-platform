const STATUS_CONFIG: Record<string, { color: string; label: string }> = {
  online: { color: '#22c55e', label: 'Online' },
  offline: { color: '#9ca3af', label: 'Offline' },
  busy: { color: '#3b82f6', label: 'Busy' },
  error: { color: '#ef4444', label: 'Error' },
  maintenance: { color: '#eab308', label: 'Maintenance' },
  pending: { color: '#f97316', label: 'Pending' },
};

interface AgentStatusBadgeProps {
  status: string;
}

export function AgentStatusBadge({ status }: AgentStatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? { color: '#9ca3af', label: status };

  return (
    <span
      aria-label={`Status: ${config.label}`}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
    >
      <span
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: config.color,
          display: 'inline-block',
        }}
      />
      {config.label}
    </span>
  );
}
