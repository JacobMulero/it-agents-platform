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
      <div style={{ textAlign: 'center', padding: 32, color: '#9ca3af' }}>
        No data available
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={200}>
      <RechartsLineChart data={data}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis
          dataKey="timestamp"
          tickFormatter={(v: string) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        />
        <YAxis />
        <Tooltip
          labelFormatter={(v) => new Date(String(v)).toLocaleString()}
          formatter={(v) => [v as number, label]}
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
