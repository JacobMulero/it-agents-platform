import { useState, useEffect, useCallback } from 'react';
import { PendingApprovalsList } from './PendingApprovalsList.js';
import type { ApprovalRequestItem } from './PendingApprovalsList.js';
import { useApiClient } from '../../hooks/useApiClient.js';

type Tab = 'pending' | 'history';

export function ApprovalsPage() {
  const api = useApiClient();
  const [activeTab, setActiveTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ApprovalRequestItem[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchRequests = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.get<ApprovalRequestItem[]>('/approval-requests?status=pending');
      setRequests(data);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [api]);

  useEffect(() => {
    void fetchRequests();
  }, [fetchRequests]);

  const handleApprove = async (id: string) => {
    await api.put(`/approval-requests/${id}/decide`, { decision: 'approved' });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  const handleReject = async (id: string) => {
    await api.put(`/approval-requests/${id}/decide`, { decision: 'rejected' });
    setRequests((prev) => prev.filter((r) => r.id !== id));
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-slate-100 mb-4">Aprobaciones</h1>
      <div className="flex gap-1 mb-4">
        <button
          role="button"
          aria-pressed={activeTab === 'pending'}
          onClick={() => setActiveTab('pending')}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            activeTab === 'pending'
              ? 'bg-slate-800 text-slate-100 font-medium'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Pendientes ({requests.length})
        </button>
        <button
          role="button"
          aria-pressed={activeTab === 'history'}
          onClick={() => setActiveTab('history')}
          className={`px-4 py-2 text-sm rounded-md transition-colors ${
            activeTab === 'history'
              ? 'bg-slate-800 text-slate-100 font-medium'
              : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          Historial
        </button>
      </div>

      {activeTab === 'pending' && (
        loading ? (
          <p className="text-slate-400">Cargando...</p>
        ) : (
          <PendingApprovalsList
            requests={requests}
            onApprove={handleApprove}
            onReject={handleReject}
          />
        )
      )}

      {activeTab === 'history' && (
        <p className="text-slate-500 p-4">Historial de decisiones (proximamente)</p>
      )}
    </div>
  );
}
