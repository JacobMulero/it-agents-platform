interface SummaryCardProps {
  title: string;
  value: number;
  subtitle?: string;
  color?: string;
  onClick?: () => void;
}

export function SummaryCard({ title, value, subtitle, color = '#3b82f6', onClick }: SummaryCardProps) {
  return (
    <div
      onClick={onClick}
      style={{
        border: '1px solid #e5e7eb',
        borderRadius: 8,
        padding: 16,
        cursor: onClick ? 'pointer' : 'default',
        borderTop: `3px solid ${color}`,
      }}
    >
      <div style={{ fontSize: 32, fontWeight: 700 }}>{value}</div>
      <div style={{ fontWeight: 600, marginTop: 4 }}>{title}</div>
      {subtitle && <div style={{ color: '#6b7280', fontSize: 14 }}>{subtitle}</div>}
    </div>
  );
}
