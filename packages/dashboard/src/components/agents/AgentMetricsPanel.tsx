import { LineChart, type ChartDataPoint } from '../charts/LineChart.js';
import { TimeRangeSelector, type TimeRange } from './TimeRangeSelector.js';

export interface MetricsData {
  cpu: ChartDataPoint[];
  memory: ChartDataPoint[];
  disk: ChartDataPoint[];
  network: ChartDataPoint[];
}

interface AgentMetricsPanelProps {
  metrics: MetricsData;
  range: TimeRange;
  onRangeChange: (range: TimeRange) => void;
}

const CHARTS: { key: keyof MetricsData; label: string; color: string }[] = [
  { key: 'cpu', label: 'CPU', color: '#3b82f6' },
  { key: 'memory', label: 'Memory', color: '#8b5cf6' },
  { key: 'disk', label: 'Disk', color: '#f59e0b' },
  { key: 'network', label: 'Network', color: '#10b981' },
];

export function AgentMetricsPanel({ metrics, range, onRangeChange }: AgentMetricsPanelProps) {
  return (
    <div>
      <div className="flex justify-between items-center mb-4">
        <h3 className="text-lg font-semibold text-slate-200">Metrics</h3>
        <TimeRangeSelector value={range} onChange={onRangeChange} />
      </div>
      <div className="grid grid-cols-2 gap-4">
        {CHARTS.map(({ key, label, color }) => (
          <div key={key} className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h4 className="text-sm font-medium text-slate-300 mb-2">{label}</h4>
            <LineChart data={metrics[key]} label={label} color={color} />
          </div>
        ))}
      </div>
    </div>
  );
}
