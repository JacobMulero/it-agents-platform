interface HealthOverviewProps {
  healthPercent: number;
  cpuAvg: number | null;
  memAvg: number | null;
  diskAvg: number | null;
}

export function HealthOverview({ healthPercent, cpuAvg, memAvg, diskAvg }: HealthOverviewProps) {
  const hasMetrics = cpuAvg !== null || memAvg !== null || diskAvg !== null;
  const barColor = healthPercent > 80 ? 'bg-emerald-500' : healthPercent > 50 ? 'bg-amber-500' : 'bg-red-500';

  return (
    <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
      <h3 className="text-slate-200 font-semibold mb-3">Health Overview</h3>
      <div className="bg-slate-700 rounded h-5 overflow-hidden">
        <div
          className={`h-full transition-all duration-300 ${barColor}`}
          style={{ width: `${healthPercent}%` }}
        />
      </div>
      <div className="text-right text-sm text-slate-400 mt-1">{healthPercent}% OK</div>
      {hasMetrics ? (
        <div className="flex gap-6 mt-3 text-slate-300 text-sm">
          <span>CPU avg: {cpuAvg}%</span>
          <span>Mem avg: {memAvg}%</span>
          <span>Disk avg: {diskAvg}%</span>
        </div>
      ) : (
        <div className="text-slate-500 mt-3 text-sm">No metric data available</div>
      )}
    </div>
  );
}
