import { useNavigate } from 'react-router-dom';
import { useAgents } from '../../hooks/useAgents.js';
import { SummaryCard } from '../../components/home/SummaryCard.js';
import { HealthOverview } from '../../components/home/HealthOverview.js';
import { ActivityFeed, type ActivityItem } from '../../components/home/ActivityFeed.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';

export function HomePage() {
  const { agents, loading } = useAgents();
  const navigate = useNavigate();

  if (loading) return <LoadingSpinner />;

  const totalAgents = agents.length;
  const onlineAgents = agents.filter((a) => a.status === 'online').length;
  const healthPercent = totalAgents > 0 ? Math.round((onlineAgents / totalAgents) * 100) : 0;

  // Placeholder activity items (will be fetched from API in future)
  const activityItems: ActivityItem[] = [];

  return (
    <div>
      <h1>Overview</h1>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
        <SummaryCard title="Total Agents" value={totalAgents} color="#3b82f6" onClick={() => navigate('/agents')} />
        <SummaryCard title="Online" value={onlineAgents} subtitle={`${healthPercent}%`} color="#22c55e" />
        <SummaryCard title="Active Alerts" value={0} color="#ef4444" />
        <SummaryCard title="Pending Approvals" value={0} color="#f97316" />
      </div>
      <HealthOverview healthPercent={healthPercent} cpuAvg={null} memAvg={null} diskAvg={null} />
      {activityItems.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <h2>Recent Activity</h2>
          <ActivityFeed items={activityItems} />
        </div>
      )}
    </div>
  );
}
