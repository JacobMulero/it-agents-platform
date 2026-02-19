interface SummaryCardProps {
  title: string;
  value: number;
  subtitle?: string;
  color?: string;
  onClick?: () => void;
}

const COLOR_MAP: Record<string, string> = {
  '#3b82f6': 'border-t-blue-500',
  '#22c55e': 'border-t-emerald-500',
  '#ef4444': 'border-t-red-500',
  '#f97316': 'border-t-orange-500',
};

export function SummaryCard({ title, value, subtitle, color = '#3b82f6', onClick }: SummaryCardProps) {
  const borderClass = COLOR_MAP[color] ?? 'border-t-blue-500';

  return (
    <div
      onClick={onClick}
      className={`bg-slate-800 border border-slate-700 border-t-3 rounded-lg p-4 transition-colors ${borderClass} ${onClick ? 'cursor-pointer hover:bg-slate-750' : ''}`}
    >
      <div className="text-3xl font-bold text-slate-100">{value}</div>
      <div className="font-semibold text-slate-300 mt-1">{title}</div>
      {subtitle && <div className="text-slate-400 text-sm">{subtitle}</div>}
    </div>
  );
}
