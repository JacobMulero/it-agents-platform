import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAgents } from '../../hooks/useAgents.js';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SummaryCard } from '../../components/home/SummaryCard.js';
import { HealthOverview } from '../../components/home/HealthOverview.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { useGroupFilter } from '../../contexts/GroupFilterContext.js';

export function HomePage() {
  const { agents, loading } = useAgents();
  const api = useApiClient();
  const navigate = useNavigate();
  const { selectedGroup } = useGroupFilter();
  const [activeAlerts, setActiveAlerts] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);

  useEffect(() => {
    // Fetch real counts (F1)
    const groupQuery = selectedGroup ? `&group=${encodeURIComponent(selectedGroup)}` : '';
    api.get<{ data: unknown[]; meta?: { total: number } }>(`/alerts?status=active&limit=1${groupQuery}`)
      .then((res) => setActiveAlerts(res.meta?.total ?? res.data.length))
      .catch(() => {});

    api.get<unknown[]>('/approval-requests?status=pending&limit=100')
      .then((data) => setPendingApprovals(Array.isArray(data) ? data.length : 0))
      .catch(() => {});
  }, [api, selectedGroup]);

  if (loading) return <LoadingSpinner />;

  const totalAgents = agents.length;
  const onlineAgents = agents.filter((a) => a.status === 'online').length;
  const healthPercent = totalAgents > 0 ? Math.round((onlineAgents / totalAgents) * 100) : 0;

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Overview</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 mb-6">
        <SummaryCard title="Total Agents" value={totalAgents} color="#3b82f6" onClick={() => navigate('/agents')} />
        <SummaryCard title="Online" value={onlineAgents} subtitle={`${healthPercent}%`} color="#22c55e" />
        <SummaryCard title="Active Alerts" value={activeAlerts} color="#ef4444" onClick={() => navigate('/agents')} />
        <SummaryCard title="Pending Approvals" value={pendingApprovals} color="#f97316" onClick={() => navigate('/approvals')} />
      </div>
      <HealthOverview healthPercent={healthPercent} cpuAvg={null} memAvg={null} diskAvg={null} />
    </div>
  );
}
