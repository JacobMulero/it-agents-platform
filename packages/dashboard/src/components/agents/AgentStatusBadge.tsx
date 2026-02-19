const STATUS_CONFIG: Record<string, { dotClass: string; textClass: string; bgClass: string; label: string }> = {
  online: { dotClass: 'bg-emerald-500', textClass: 'text-emerald-400', bgClass: 'bg-emerald-500/10 border-emerald-500/20', label: 'Online' },
  offline: { dotClass: 'bg-slate-500', textClass: 'text-slate-400', bgClass: 'bg-slate-500/10 border-slate-500/20', label: 'Offline' },
  busy: { dotClass: 'bg-blue-500', textClass: 'text-blue-400', bgClass: 'bg-blue-500/10 border-blue-500/20', label: 'Busy' },
  error: { dotClass: 'bg-red-500', textClass: 'text-red-400', bgClass: 'bg-red-500/10 border-red-500/20', label: 'Error' },
  maintenance: { dotClass: 'bg-amber-500', textClass: 'text-amber-400', bgClass: 'bg-amber-500/10 border-amber-500/20', label: 'Maintenance' },
  pending: { dotClass: 'bg-orange-500', textClass: 'text-orange-400', bgClass: 'bg-orange-500/10 border-orange-500/20', label: 'Pending' },
};

const DEFAULT_CONFIG = { dotClass: 'bg-slate-500', textClass: 'text-slate-400', bgClass: 'bg-slate-500/10 border-slate-500/20' };

interface AgentStatusBadgeProps {
  status: string;
}

export function AgentStatusBadge({ status }: AgentStatusBadgeProps) {
  const config = STATUS_CONFIG[status] ?? { ...DEFAULT_CONFIG, label: status };

  return (
    <span
      aria-label={`Status: ${config.label}`}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-medium border ${config.bgClass} ${config.textClass}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${config.dotClass}`} />
      {config.label}
    </span>
  );
}
