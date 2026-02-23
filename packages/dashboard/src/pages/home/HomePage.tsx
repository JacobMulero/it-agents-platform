import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Alert } from '@it-agents/shared';
import { useAgents } from '../../hooks/useAgents.js';
import { useApiClient } from '../../hooks/useApiClient.js';
import { SummaryCard } from '../../components/home/SummaryCard.js';
import { HealthOverview } from '../../components/home/HealthOverview.js';
import { LoadingSpinner } from '../../components/LoadingSpinner.js';
import { useGroupFilter } from '../../contexts/GroupFilterContext.js';
import { useIsMobile } from '../../hooks/useIsMobile.js';
import { MobileOnCallPanel } from './MobileOnCallPanel.js';
import { enqueueOfflineAction } from '../../offline/offline-queue.js';
import { useNetworkStatus } from '../../hooks/useNetworkStatus.js';
import type { ApprovalRequestItem } from '../approvals/PendingApprovalsList.js';

export function HomePage() {
  const { agents, loading } = useAgents();
  const api = useApiClient();
  const navigate = useNavigate();
  const { selectedGroup } = useGroupFilter();
  const [activeAlerts, setActiveAlerts] = useState(0);
  const [pendingApprovals, setPendingApprovals] = useState(0);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequestItem[]>([]);
  const isMobile = useIsMobile();
  const { online } = useNetworkStatus();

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

  useEffect(() => {
    if (!isMobile) return;
    const groupQuery = selectedGroup ? `&group=${encodeURIComponent(selectedGroup)}` : '';
    api.get<{ data: Alert[] }>(`/alerts?status=active&limit=10${groupQuery}`)
      .then((res) => setAlerts(res.data ?? []))
      .catch(() => setAlerts([]));
    api.get<ApprovalRequestItem[]>(`/approval-requests?status=pending&limit=10${groupQuery}`)
      .then((data) => setApprovals(Array.isArray(data) ? data : []))
      .catch(() => setApprovals([]));
  }, [api, isMobile, selectedGroup]);

  if (loading) return <LoadingSpinner />;

  const totalAgents = agents.length;
  const onlineAgents = agents.filter((a) => a.status === 'online').length;
  const healthPercent = totalAgents > 0 ? Math.round((onlineAgents / totalAgents) * 100) : 0;

  const handleAcknowledge = async (alertId: string) => {
    if (!online) {
      await enqueueOfflineAction({
        id: `ack-${alertId}-${Date.now()}`,
        method: 'POST',
        path: `/alerts/${alertId}/acknowledge`,
        createdAt: new Date().toISOString(),
      });
      setAlerts((prev) => prev.filter((item) => item.id !== alertId));
      return;
    }
    try {
      await api.post(`/alerts/${alertId}/acknowledge`);
      setAlerts((prev) => prev.filter((item) => item.id !== alertId));
    } catch {
      // ignore
    }
  };

  const handleApprove = async (id: string) => {
    if (!online) {
      await enqueueOfflineAction({
        id: `approve-${id}-${Date.now()}`,
        method: 'PUT',
        path: `/approval-requests/${id}/decide`,
        body: { decision: 'approved' },
        createdAt: new Date().toISOString(),
      });
      setApprovals((prev) => prev.filter((item) => item.id !== id));
      return;
    }
    try {
      await api.put(`/approval-requests/${id}/decide`, { decision: 'approved' });
      setApprovals((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // ignore
    }
  };

  const handleReject = async (id: string) => {
    if (!online) {
      await enqueueOfflineAction({
        id: `reject-${id}-${Date.now()}`,
        method: 'PUT',
        path: `/approval-requests/${id}/decide`,
        body: { decision: 'rejected' },
        createdAt: new Date().toISOString(),
      });
      setApprovals((prev) => prev.filter((item) => item.id !== id));
      return;
    }
    try {
      await api.put(`/approval-requests/${id}/decide`, { decision: 'rejected' });
      setApprovals((prev) => prev.filter((item) => item.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-6">Overview</h1>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-4 mb-6">
        <SummaryCard title="Total Agents" value={totalAgents} color="#3b82f6" onClick={() => navigate('/agents')} />
        <SummaryCard title="Online" value={onlineAgents} subtitle={`${healthPercent}%`} color="#22c55e" />
        <SummaryCard title="Active Alerts" value={activeAlerts} color="#ef4444" onClick={() => navigate('/agents')} />
        <SummaryCard title="Pending Approvals" value={pendingApprovals} color="#f97316" onClick={() => navigate('/approvals')} />
      </div>
      {isMobile ? (
        <MobileOnCallPanel
          alerts={alerts.map((alert) => ({
            id: alert.id,
            severity: alert.severity,
            status: alert.status,
            message: alert.message,
            fired_at: alert.fired_at,
          }))}
          approvals={approvals}
          agents={agents}
          onAcknowledge={handleAcknowledge}
          onApprove={handleApprove}
          onReject={handleReject}
          onViewAgent={(id) => navigate(`/agents/${id}`)}
        />
      ) : (
        <HealthOverview healthPercent={healthPercent} cpuAvg={null} memAvg={null} diskAvg={null} />
      )}
    </div>
  );
}
