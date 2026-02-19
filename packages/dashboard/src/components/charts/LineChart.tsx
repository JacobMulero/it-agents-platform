import {
  ResponsiveContainer,
  LineChart as RechartsLineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';

export interface ChartDataPoint {
  timestamp: string;
  value: number | null;
}

interface LineChartProps {
  data: ChartDataPoint[];
  label: string;
  color?: string;
}

export function LineChart({ data, label, color = '#3b82f6' }: LineChartProps) {
  if (data.length === 0) {
    return (
      <div className="text-center py-8 text-slate-500 text-sm">
        No data available
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={200}>
      <RechartsLineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" stroke="#334155" />
        <XAxis
          dataKey="timestamp"
          tickFormatter={(v: string) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          stroke="#64748b"
          fontSize={12}
        />
        <YAxis stroke="#64748b" fontSize={12} />
        <Tooltip
          labelFormatter={(v) => new Date(String(v)).toLocaleString()}
          formatter={(v) => [v as number, label]}
          contentStyle={{ backgroundColor: '#1e293b', border: '1px solid #334155', borderRadius: 8, color: '#e2e8f0' }}
        />
        <Line
          type="monotone"
          dataKey="value"
          stroke={color}
          dot={false}
          connectNulls={false}
          name={label}
        />
      </RechartsLineChart>
    </ResponsiveContainer>
  );
}
