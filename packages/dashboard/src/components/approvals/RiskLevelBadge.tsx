import type { RiskLevel } from '@it-agents/shared';

const RISK_STYLES: Record<RiskLevel, string> = {
  low: 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20',
  medium: 'bg-amber-500/10 text-amber-400 border-amber-500/20',
  high: 'bg-orange-500/10 text-orange-400 border-orange-500/20',
  critical: 'bg-red-500/10 text-red-400 border-red-500/20',
};

const RISK_LABELS: Record<RiskLevel, string> = {
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  critical: 'Critical',
};

interface RiskLevelBadgeProps {
  level: RiskLevel;
}

export function RiskLevelBadge({ level }: RiskLevelBadgeProps) {
  const label = RISK_LABELS[level];

  return (
    <span
      aria-label={`Risk: ${label}`}
      className={`inline-block px-2 py-0.5 rounded text-xs font-semibold border ${RISK_STYLES[level]}`}
    >
      {label}
    </span>
  );
}
