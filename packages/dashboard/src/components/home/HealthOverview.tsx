interface HealthOverviewProps {
  healthPercent: number;
  cpuAvg: number | null;
  memAvg: number | null;
  diskAvg: number | null;
}

export function HealthOverview({ healthPercent, cpuAvg, memAvg, diskAvg }: HealthOverviewProps) {
  const hasMetrics = cpuAvg !== null || memAvg !== null || diskAvg !== null;

  return (
    <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 16 }}>
      <h3 style={{ margin: '0 0 12px' }}>Health Overview</h3>
      <div style={{ background: '#e5e7eb', borderRadius: 4, height: 20, overflow: 'hidden' }}>
        <div
          style={{
            width: `${healthPercent}%`,
            height: '100%',
            backgroundColor: healthPercent > 80 ? '#22c55e' : healthPercent > 50 ? '#eab308' : '#ef4444',
            transition: 'width 0.3s',
          }}
        />
      </div>
      <div style={{ textAlign: 'right', fontSize: 14, marginTop: 4 }}>{healthPercent}% OK</div>
      {hasMetrics ? (
        <div style={{ display: 'flex', gap: 24, marginTop: 12, color: '#374151' }}>
          <span>CPU avg: {cpuAvg}%</span>
          <span>Mem avg: {memAvg}%</span>
          <span>Disk avg: {diskAvg}%</span>
        </div>
      ) : (
        <div style={{ color: '#9ca3af', marginTop: 12 }}>No metric data available</div>
      )}
    </div>
  );
}
